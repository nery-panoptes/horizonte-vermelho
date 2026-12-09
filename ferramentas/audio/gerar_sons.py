#!/usr/bin/env python3
"""Gera os arquivos de áudio finais de Horizonte Vermelho em public/audio/.

Dois tipos de arquivo saem daqui:

- **Originais**: sintetizados do zero com numpy, com semente fixa.
  Rodar de novo produz o mesmo som.
- **Derivados CC0**: recortes, filtros e normalização de arquivos CC0 da biblioteca
  de estudo da D05 (03_ARTE_2D/referencias/delegacao_05/audio_estudo).
  Autor, página e licença de cada um estão em FONTES_CC0 e em CREDITOS_ASSETS.md.

Os sons curtos de interface, a votação, os desfechos e a fala de Phi não são
arquivos: o aplicativo os sintetiza em Web Audio (src/audio/synth.ts e phiSpeech.ts).

Os laços são circulares: filtros no domínio da frequência e eventos somados
com volta ao início. Por isso emendam sem clique.

Requisitos: Python 3, numpy e ffmpeg. Não acessa a internet.

    python3 ferramentas/audio/gerar_sons.py
"""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

SR = 48_000
RAIZ_APP = Path(__file__).resolve().parents[2]
SAIDA = RAIZ_APP / "public" / "audio"
ESTUDO = RAIZ_APP.parent / "03_ARTE_2D" / "referencias" / "delegacao_05" / "audio_estudo"

FONTES_CC0 = {
    "wind1": {
        "arquivo": "5_tempestade_impacto_escudo/wind1/wind1.wav",
        "titulo": "wind1",
        "autor": "Luke.RUSTLTD",
        "pagina": "https://opengameart.org/content/wind1",
        "licenca": "CC0 1.0",
    },
    "explosao": {
        "arquivo": "5_tempestade_impacto_escudo/muffled-distant-explosion/nenadsimic__muffled_distant_explosion.ogg",
        "titulo": "Muffled Distant Explosion",
        "autor": "NenadSimic",
        "pagina": "https://opengameart.org/content/muffled-distant-explosion",
        "licenca": "CC0 1.0",
    },
    "escudo": {
        "arquivo": "5_tempestade_impacto_escudo/space-ship-shield-sounds/space_shield_sounds_-_4.wav",
        "titulo": "Space Ship Shield Sounds (arquivo 4)",
        "autor": "bart",
        "pagina": "https://opengameart.org/content/space-ship-shield-sounds",
        "licenca": "CC0 1.0",
    },
    "zumbido": {
        "arquivo": "2_alarmes_falhas_eletricas/electric-buzz/buzz.ogg",
        "titulo": "Electric Buzz",
        "autor": "themightyglider",
        "pagina": "https://opengameart.org/content/electric-buzz",
        "licenca": "CC0 1.0",
    },
}


# ---------------------------------------------------------------- utilidades

def segundos(s: float) -> int:
    return int(round(s * SR))


def db(valor: float) -> float:
    return 10 ** (valor / 20)


def ruido(rng: np.random.Generator, n: int) -> np.ndarray:
    return rng.standard_normal(n)


def filtro_circular(x: np.ndarray, baixa: float | None = None, alta: float | None = None, inclinacao: float = 0.0) -> np.ndarray:
    """Filtro no domínio da frequência. É circular, então preserva a emenda dos laços.

    baixa: corta abaixo (passa-altas). alta: corta acima (passa-baixas).
    inclinacao: dB por oitava a partir de 100 Hz (negativo deixa mais escuro).
    """
    espectro = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    ganho = np.ones_like(f)
    if baixa:
        ganho *= 1 / np.sqrt(1 + (baixa / np.maximum(f, 1e-6)) ** 8)
    if alta:
        ganho *= 1 / np.sqrt(1 + (f / alta) ** 8)
    if inclinacao:
        oitavas = np.log2(np.maximum(f, 20) / 100)
        ganho *= 10 ** (inclinacao * oitavas / 20)
    ganho[0] = 0
    return np.fft.irfft(espectro * ganho, n=len(x))


def tom(freq: float, n: int, fase: float = 0.0) -> np.ndarray:
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * freq * t + fase)


def somar_circular(destino: np.ndarray, evento: np.ndarray, inicio: int) -> None:
    for i in range(0, len(evento)):
        destino[(inicio + i) % len(destino)] += evento[i]


def somar_circular_rapido(destino: np.ndarray, evento: np.ndarray, inicio: int) -> None:
    n = len(destino)
    fim = inicio + len(evento)
    if fim <= n:
        destino[inicio:fim] += evento
    else:
        corte = n - inicio
        destino[inicio:] += evento[:corte]
        destino[: fim - n] += evento[corte:]


def envelope(n: int, ataque: float, queda: float) -> np.ndarray:
    t = np.arange(n) / SR
    env = np.exp(-t / max(queda, 1e-4))
    a = segundos(ataque)
    if a > 0:
        env[:a] *= np.linspace(0, 1, a)
    return env


def rampa(n: int, entrada: float, saida: float) -> np.ndarray:
    env = np.ones(n)
    a, b = segundos(entrada), segundos(saida)
    if a:
        env[:a] = np.linspace(0, 1, a) ** 2
    if b:
        env[-b:] = np.linspace(1, 0, b) ** 2
    return env


def normalizar_rms(x: np.ndarray, alvo_db: float, teto_db: float = -3.0) -> np.ndarray:
    rms = np.sqrt(np.mean(x ** 2)) + 1e-12
    y = x * (db(alvo_db) / rms)
    pico = np.abs(y).max()
    if pico > db(teto_db):
        y *= db(teto_db) / pico
    return y


def normalizar_pico(x: np.ndarray, alvo_db: float) -> np.ndarray:
    return x * (db(alvo_db) / (np.abs(x).max() + 1e-12))


def varredura(f0: float, f1: float, n: int, exponencial: bool = True) -> np.ndarray:
    if exponencial:
        freq = f0 * (f1 / f0) ** (np.arange(n) / max(n - 1, 1))
    else:
        freq = np.linspace(f0, f1, n)
    return np.sin(2 * np.pi * np.cumsum(freq) / SR)


def passa_baixa_variavel(x: np.ndarray, cortes: np.ndarray) -> np.ndarray:
    """Passa-baixas de um polo com corte que muda no tempo (blocos de 64 amostras)."""
    y = np.zeros_like(x)
    estado = 0.0
    bloco = 64
    for i in range(0, len(x), bloco):
        fc = float(cortes[min(i, len(cortes) - 1)])
        a = np.exp(-2 * np.pi * fc / SR)
        trecho = x[i : i + bloco]
        saida = np.empty_like(trecho)
        for j, v in enumerate(trecho):
            estado = (1 - a) * v + a * estado
            saida[j] = estado
        y[i : i + bloco] = saida
    return y


def ler_fonte(chave: str) -> np.ndarray:
    caminho = ESTUDO / FONTES_CC0[chave]["arquivo"]
    if not caminho.exists():
        sys.exit(f"Arquivo CC0 de origem não encontrado: {caminho}")
    bruto = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(caminho), "-ac", "1", "-ar", str(SR), "-f", "f64le", "-"],
        check=True,
        capture_output=True,
    ).stdout
    return np.frombuffer(bruto, dtype=np.float64).copy()


def gravar(nome: str, x: np.ndarray, laco: bool) -> dict:
    x = np.clip(x, -1, 1)
    with tempfile.TemporaryDirectory() as pasta:
        wav = Path(pasta) / f"{nome}.wav"
        with wave.open(str(wav), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((x * 32767).astype("<i2").tobytes())
        destino = SAIDA / f"{nome}.m4a"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-c:a", "aac", "-b:a", "64k", "-ar", str(SR), "-ac", "1",
             "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", str(destino)],
            check=True,
        )
    pico = 20 * np.log10(np.abs(x).max() + 1e-12)
    rms = 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-12)
    return {
        "arquivo": f"{nome}.m4a",
        "duracao_s": round(len(x) / SR, 3),
        "laco": laco,
        "pico_dbfs": round(float(pico), 1),
        "rms_dbfs": round(float(rms), 1),
        "bytes": destino.stat().st_size,
    }


# ---------------------------------------------------------------- laços originais

def amb_base(rng: np.random.Generator) -> np.ndarray:
    n = segundos(12)
    hum = 1.0 * tom(55, n) + 0.5 * tom(110, n, 0.4) + 0.22 * tom(165, n, 1.1) + 0.1 * tom(220, n, 2.0)
    t = np.arange(n) / SR
    hum *= 1 + 0.08 * np.sin(2 * np.pi * t * (2 / 12))
    ar = filtro_circular(ruido(rng, n), baixa=70, alta=650, inclinacao=-3)
    ar *= 1 + 0.15 * np.sin(2 * np.pi * t * (3 / 12) + 1.0)
    mix = normalizar_rms(hum, -30) + normalizar_rms(ar, -27)
    return normalizar_rms(mix, -24, -8)


def amb_life_support(rng: np.random.Generator) -> np.ndarray:
    n = segundos(8)
    t = np.arange(n) / SR
    ar = filtro_circular(ruido(rng, n), baixa=260, alta=2400, inclinacao=-2)
    respiracao = 0.35 + 0.65 * np.sin(np.pi * t * (2 / 8)) ** 2
    ventoinha = 0.6 * tom(90, n) + 0.3 * tom(180, n, 0.7)
    mix = normalizar_rms(ar * respiracao, -26) + normalizar_rms(ventoinha, -34)
    return normalizar_rms(mix, -24, -8)


def bolha(rng: np.random.Generator) -> np.ndarray:
    dur = rng.uniform(0.03, 0.065)
    n = segundos(dur)
    f0 = rng.uniform(380, 820)
    return varredura(f0, f0 * rng.uniform(1.4, 1.8), n) * envelope(n, 0.003, dur / 3)


def amb_energy(rng: np.random.Generator) -> np.ndarray:
    n = segundos(8)
    t = np.arange(n) / SR
    hum = 1.0 * tom(62.5, n) + 0.55 * tom(125, n, 0.3) + 0.3 * tom(187.5, n, 0.9) + 0.12 * tom(250, n, 1.7)
    hum *= 1 + 0.12 * np.sin(2 * np.pi * t * (2 / 8))
    bolhas = np.zeros(n)
    for inicio in np.sort(rng.uniform(0, 8, 28)):
        somar_circular_rapido(bolhas, bolha(rng) * rng.uniform(0.4, 1.0), segundos(inicio))
    corpo = filtro_circular(ruido(rng, n), baixa=40, alta=300)
    mix = normalizar_rms(hum, -28) + normalizar_rms(bolhas, -34) + normalizar_rms(corpo, -36)
    return normalizar_rms(mix, -24, -8)


def gota(rng: np.random.Generator) -> np.ndarray:
    n = segundos(0.22)
    f0 = rng.uniform(1150, 1500)
    corpo = varredura(f0, f0 * 0.55, segundos(0.05))
    som = np.zeros(n)
    som[: len(corpo)] = corpo * envelope(len(corpo), 0.001, 0.02)
    anel = tom(f0 * 0.62, n) * envelope(n, 0.002, 0.06) * 0.35
    return som + anel


def amb_biohabitat(rng: np.random.Generator) -> np.ndarray:
    n = segundos(8)
    t = np.arange(n) / SR
    gotas = np.zeros(n)
    for inicio in [0.4, 1.55, 2.3, 3.9, 5.05, 6.3, 7.2]:
        somar_circular_rapido(gotas, gota(rng) * rng.uniform(0.5, 1.0), segundos(inicio + rng.uniform(-0.08, 0.08)))
    bomba = filtro_circular(ruido(rng, n), baixa=45, alta=220)
    bomba *= 0.45 + 0.55 * np.sin(np.pi * t * (4 / 8)) ** 4
    motor = 0.5 * tom(50, n) + 0.2 * tom(100, n)
    mix = normalizar_rms(gotas, -32) + normalizar_rms(bomba, -28) + normalizar_rms(motor, -36)
    return normalizar_rms(mix, -24, -8)


def rele(rng: np.random.Generator) -> np.ndarray:
    n = segundos(0.05)
    clique = filtro_circular(ruido(rng, n), baixa=1500, alta=7000) * envelope(n, 0.0005, 0.004)
    anel = tom(rng.uniform(1800, 2400), n) * envelope(n, 0.0005, 0.012) * 0.3
    return clique + anel


def amb_comms(rng: np.random.Generator) -> np.ndarray:
    n = segundos(8)
    t = np.arange(n) / SR
    estatica = filtro_circular(ruido(rng, n), baixa=1800, alta=7500)
    estatica *= 0.6 + 0.4 * np.sin(2 * np.pi * t * (5 / 8)) ** 2
    estalos = np.zeros(n)
    for inicio in rng.uniform(0, 8, 40):
        somar_circular_rapido(estalos, filtro_circular(ruido(rng, 96), baixa=2000) * envelope(96, 0.0002, 0.0006) * rng.uniform(0.2, 1), segundos(inicio))
    reles = np.zeros(n)
    for inicio in [0.9, 1.05, 3.4, 5.7, 5.82, 7.1]:
        somar_circular_rapido(reles, rele(rng), segundos(inicio))
    leito = filtro_circular(ruido(rng, n), baixa=60, alta=500, inclinacao=-3)
    mix = normalizar_rms(estatica, -36) + normalizar_rms(estalos, -40) + normalizar_rms(reles, -32) + normalizar_rms(leito, -30)
    return normalizar_rms(mix, -25, -8)


def amb_contamination(rng: np.random.Generator) -> np.ndarray:
    n = segundos(6)
    t = np.arange(n) / SR
    depurador = filtro_circular(ruido(rng, n), baixa=150, alta=900)
    depurador *= 0.4 + 0.6 * np.sin(np.pi * t * (4 / 6)) ** 2
    leito = 0.6 * tom(146.67, n) + 0.45 * tom(220, n, 0.5)
    leito *= 0.7 + 0.3 * np.sin(2 * np.pi * t * (1 / 6))
    mix = normalizar_rms(depurador, -28) + normalizar_rms(leito, -33)
    return normalizar_rms(mix, -25, -8)


def radar(rng: np.random.Generator) -> np.ndarray:
    n = segundos(2)
    ping = (tom(600, n) + 0.18 * tom(1200, n, 0.3)) * envelope(n, 0.004, 0.32)
    eco = tom(600, n) * envelope(n, 0.01, 0.25) * 0.22
    x = ping.copy()
    somar_circular_rapido(x, eco, segundos(0.28))
    x += filtro_circular(ruido(rng, n), baixa=200, alta=1400) * 0.004
    return normalizar_pico(x, -9)


def shield_hum(rng: np.random.Generator) -> np.ndarray:
    n = segundos(4)
    t = np.arange(n) / SR
    corpo = 1.0 * tom(60, n) + 0.5 * tom(120, n, 0.4) + 0.25 * tom(180, n, 1.2) + 0.08 * tom(300, n)
    brilho = filtro_circular(ruido(rng, n), baixa=1800, alta=4200) * (0.5 + 0.5 * np.sin(2 * np.pi * t * 4) ** 2)
    mix = normalizar_rms(corpo, -27) + normalizar_rms(brilho, -40)
    return normalizar_rms(mix, -25, -8)


# ---------------------------------------------------------------- derivados CC0

def laco_cruzado(x: np.ndarray, duracao: float, cruzamento: float) -> np.ndarray:
    n, c = segundos(duracao), segundos(cruzamento)
    corpo = x[:n].copy()
    cauda = x[n : n + c]
    fade = np.linspace(0, 1, c)
    corpo[:c] = corpo[:c] * np.sqrt(fade) + cauda * np.sqrt(1 - fade)
    return corpo


def storm_wind(rng: np.random.Generator) -> np.ndarray:
    vento = ler_fonte("wind1")[segundos(10) : segundos(33)]
    vento = filtro_circular(vento, baixa=35, alta=750, inclinacao=-1.5)
    return normalizar_rms(laco_cruzado(vento, 20, 2.5), -24, -8)


def storm_approach(rng: np.random.Generator) -> np.ndarray:
    n = segundos(6)
    vento = ler_fonte("wind1")[segundos(40) : segundos(40) + n]
    cortes = np.linspace(300, 1400, n) ** 1.0
    vento = passa_baixa_variavel(vento, cortes)
    ronco = filtro_circular(ruido(rng, n), baixa=25, alta=90)
    crescendo = np.linspace(0, 1, n) ** 1.6
    saida = np.ones(n)
    saida[-segundos(1.2):] = np.linspace(1, 0, segundos(1.2)) ** 2
    mix = (normalizar_rms(vento, -24) + normalizar_rms(ronco, -26)) * crescendo * saida
    return normalizar_pico(mix, -6)


def impact_external(rng: np.random.Generator) -> np.ndarray:
    x = ler_fonte("explosao")
    x = filtro_circular(np.concatenate([x, np.zeros(segundos(0.5))]), baixa=25, alta=900)
    x = x[: segundos(4.6)] * rampa(segundos(4.6), 0.004, 0.6)
    return normalizar_pico(x, -4)


def shield_charge(rng: np.random.Generator) -> np.ndarray:
    x = ler_fonte("escudo")
    x = x * rampa(len(x), 0.01, 0.25)
    return normalizar_pico(x, -6)


def electric_fail(rng: np.random.Generator) -> np.ndarray:
    x = ler_fonte("zumbido")
    x = filtro_circular(np.concatenate([x, np.zeros(segundos(0.1))]), baixa=120, alta=7000)
    x = x * rampa(len(x), 0.003, 0.2)
    return normalizar_pico(x, -9)


# ---------------------------------------------------------------- eventos originais

def precursor_wave(rng: np.random.Generator) -> np.ndarray:
    n = segundos(3.2)
    t = np.arange(n) / SR
    clarao = ruido(rng, n) * envelope(n, 0.012, 0.55)
    cortes = 300 + 7700 * np.exp(-t / 0.45)
    clarao = passa_baixa_variavel(clarao, cortes)
    pancada = tom(45, n) * envelope(n, 0.02, 0.7)
    interferencia = np.zeros(n)
    for inicio in [0.35, 0.62, 0.81, 1.25]:
        m = segundos(0.06)
        trecho = tom(1750 + rng.uniform(-120, 120), m) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 37 * np.arange(m) / SR)))
        somar_circular_rapido(interferencia, trecho * rampa(m, 0.003, 0.01) * rng.uniform(0.3, 0.6), segundos(inicio))
    mix = normalizar_rms(clarao, -20) + normalizar_rms(pancada, -22) + normalizar_rms(interferencia, -34)
    return normalizar_pico(mix * rampa(n, 0.0, 0.4), -5)


def baque(rng: np.random.Generator, grave: float) -> np.ndarray:
    n = segundos(0.35)
    corpo = tom(grave, n) * envelope(n, 0.002, 0.08)
    clique = filtro_circular(ruido(rng, n), baixa=500, alta=4000) * envelope(n, 0.0005, 0.006) * 0.3
    return corpo + clique


def power_down(rng: np.random.Generator) -> np.ndarray:
    n = segundos(2.6)
    queda = (varredura(220, 38, segundos(1.9)) + 0.4 * varredura(440, 76, segundos(1.9)))
    queda *= np.linspace(1, 0, len(queda)) ** 1.5
    x = np.zeros(n)
    x[: len(queda)] += normalizar_rms(queda, -22)
    for i, inicio in enumerate([0.15, 0.7, 1.25, 1.8]):
        somar_circular_rapido(x, normalizar_pico(baque(rng, 90 - i * 10), db(-10 - i * 2) * 1.0), segundos(inicio))
    return normalizar_pico(x * rampa(n, 0.005, 0.3), -6)


def reboot_partial(rng: np.random.Generator) -> np.ndarray:
    n = segundos(1.9)
    x = np.zeros(n)
    for i, (f0, f1) in enumerate([(70, 120), (95, 180), (130, 330)]):
        m = segundos(0.42)
        trecho = (varredura(f0, f1, m) + 0.3 * varredura(f0 * 2, f1 * 2, m)) * rampa(m, 0.02, 0.12)
        somar_circular_rapido(x, trecho * (0.6 + 0.2 * i), segundos(0.05 + i * 0.55))
    zumbido = tom(330, segundos(0.5)) * rampa(segundos(0.5), 0.05, 0.3) * 0.3
    somar_circular_rapido(x, zumbido, segundos(1.35))
    return normalizar_pico(x * rampa(n, 0.0, 0.1), -8)


def quarantine_seal(rng: np.random.Generator) -> np.ndarray:
    n = segundos(2.4)
    sopro = filtro_circular(ruido(rng, n), baixa=900, alta=5200) * envelope(n, 0.04, 0.5)
    x = normalizar_rms(sopro, -26)
    somar_circular_rapido(x, normalizar_pico(baque(rng, 70), db(-8)), segundos(0.95))
    trava = rele(rng) * 0.8
    somar_circular_rapido(x, trava, segundos(1.25))
    somar_circular_rapido(x, trava * 0.6, segundos(1.33))
    return normalizar_pico(x * rampa(n, 0.0, 0.3), -7)


# ---------------------------------------------------------------- execução

GERADORES = [
    # nome, função, laço?, origem
    ("amb_base", amb_base, True, "original"),
    ("amb_life_support", amb_life_support, True, "original"),
    ("amb_energy", amb_energy, True, "original"),
    ("amb_biohabitat", amb_biohabitat, True, "original"),
    ("amb_comms", amb_comms, True, "original"),
    ("amb_contamination", amb_contamination, True, "original"),
    ("radar_loop", radar, True, "original"),
    ("shield_hum", shield_hum, True, "original"),
    ("storm_wind", storm_wind, True, "wind1"),
    ("precursor_wave", precursor_wave, False, "original"),
    ("power_down", power_down, False, "original"),
    ("reboot_partial", reboot_partial, False, "original"),
    ("quarantine_seal", quarantine_seal, False, "original"),
    ("storm_approach", storm_approach, False, "wind1"),
    ("impact_external", impact_external, False, "explosao"),
    ("shield_charge", shield_charge, False, "escudo"),
    ("electric_fail", electric_fail, False, "zumbido"),
]


def main() -> None:
    SAIDA.mkdir(parents=True, exist_ok=True)
    relatorio = []
    for indice, (nome, funcao, laco, origem) in enumerate(GERADORES):
        rng = np.random.default_rng(20261205 + indice)
        dados = gravar(nome, funcao(rng), laco)
        dados["origem"] = "original" if origem == "original" else {k: v for k, v in FONTES_CC0[origem].items()}
        relatorio.append(dados)
        print(f"{dados['arquivo']:<24} {dados['duracao_s']:>6.2f} s  {dados['bytes'] / 1024:>6.1f} KB  pico {dados['pico_dbfs']:>6.1f}  rms {dados['rms_dbfs']:>6.1f}  {origem}")
    (Path(__file__).parent / "sons_gerados.json").write_text(json.dumps(relatorio, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    total = sum(item["bytes"] for item in relatorio)
    print(f"Total: {len(relatorio)} arquivos, {total / 1024:.1f} KB")


if __name__ == "__main__":
    main()
