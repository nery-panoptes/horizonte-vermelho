import { useSession } from "../../app/SessionContext";
import { AdminPage } from "../admin/AdminPage";
import { MissionBrand } from "../../components/MissionBrand";

export function ControlRecoverySteps() {
  return (
    <div className="control-recovery">
      <p><strong>Este navegador não possui mais o vínculo administrativo.</strong> Isso pode acontecer quando uma aba Privada é fechada ou os dados do navegador são apagados.</p>
      <ol>
        <li>No Mac da Estação, clique em <strong>Controle</strong>, no canto inferior direito.</li>
        <li>Escolha <strong>Recuperar acesso do Controle</strong> e confirme.</li>
        <li>Leia o QR novo com este celular e confirme os três dígitos no Mac.</li>
      </ol>
      <p>A sessão, as equipes, as respostas e os cronômetros não serão apagados.</p>
    </div>
  );
}

export function ControlPage() {
  const { state, controlPairing, connectionError } = useSession();
  if (controlPairing?.kind !== "paired") {
    const title = controlPairing?.kind === "waiting" ? "Confirme no Mac" : controlPairing?.kind === "refused" ? "Pareamento recusado" : controlPairing?.kind === "other-controller" ? "Outro Controle já está ativo" : "Controle não pareado";
    return (
      <main className="control-pairing">
        <section className="control-pairing__terminal">
          <MissionBrand className="pairing__brand" />
          <p className="eyebrow">Base Horizonte · sessão {state.id}</p>
          <h1>{title}</h1>
          {controlPairing?.kind === "waiting" ? (
            <><p>Os mesmos três dígitos devem aparecer na Estação:</p><strong className="control-pairing__digits">{controlPairing.digits}</strong><p>A mesa será liberada quando o operador confirmar este aparelho.</p></>
          ) : controlPairing?.kind === "refused" ? <p>Peça ao operador que gere um novo QR e leia novamente.</p>
            : controlPairing?.kind === "other-controller" ? <ControlRecoverySteps />
              : <p>Leia, neste celular, o QR administrativo exibido pelo Mac.</p>}
          {connectionError && <p className="station-pairing__alert" role="alert">{connectionError}</p>}
          <button className="button" onClick={() => window.location.reload()}>Atualizar estado</button>
        </section>
      </main>
    );
  }

  return <AdminPage />;
}
