import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function QrCode({ value, label }: { value: string; label: string }) {
  const [source, setSource] = useState("");
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, { width: 320, margin: 2, color: { dark: "#07111f", light: "#f4f8ff" } })
      .then((url) => { if (active) setSource(url); });
    return () => { active = false; };
  }, [value]);
  return source ? <img className="qr-code" src={source} alt={`QR Code para ${label}`} /> : <div className="qr-code qr-code--loading">Gerando QR…</div>;
}
