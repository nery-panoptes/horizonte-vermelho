import { SECTORS } from "../../app/config";
import { MAX_REGISTERED_PARTICIPANTS_PER_SECTOR, SECTOR_IDS, type GameCommand, type SessionState } from "../../domain";

export function TeamManagement({ state, run, locked = false }: { state: SessionState; run: (command: GameCommand, success?: string) => void; locked?: boolean }) {
  return (
    <div className="team-management-grid">
      {SECTOR_IDS.map((sectorId) => {
        const sector = state.sectors[sectorId];
        const participants = sector.participantIds.map((id) => state.participants[id]).filter((participant) => participant?.active);
        const leader = sector.leaderParticipantId ? state.participants[sector.leaderParticipantId] : null;
        return (
          <details className="team-management" key={sectorId}>
            <summary><span className={`sector-symbol sector-${sectorId}`}>{SECTORS[sectorId].symbol}</span><span><strong>{SECTORS[sectorId].shortName}</strong><small>{participants.length}/{MAX_REGISTERED_PARTICIPANTS_PER_SECTOR} integrante(s)</small></span><span>Gerenciar</span></summary>
            <div className="team-management__body">
              {sector.leaderParticipantId && sector.leaderDeviceId === null && <p className="transfer-pending">Transferência pendente: {leader?.name} deve abrir o QR deste setor no novo aparelho.</p>}
              {participants.map((participant) => {
                const isLeader = participant.id === sector.leaderParticipantId;
                return (
                  <div className="participant-admin-row" key={participant.id}>
                    <div><strong>{participant.name}</strong><small>{isLeader ? "Líder atual" : "Tripulante"}</small></div>
                    <div className="participant-admin-actions">
                      {!isLeader && sector.leaderDeviceId && <button className="button button--small" disabled={locked} onClick={() => run({ type: "TRANSFER_LEADER", actor: { kind: "admin", uid: state.adminUid }, sectorId, participantId: participant.id, newDeviceId: sector.leaderDeviceId!, reason: "Troca de porta-voz no mesmo terminal", nowMs: Date.now() }, `${participant.name} agora é Líder do setor.`)}>Tornar Líder</button>}
                      <button className="button button--small" disabled={locked} onClick={() => run({ type: "PREPARE_DEVICE_TRANSFER", actor: { kind: "admin", uid: state.adminUid }, sectorId, participantId: participant.id, reason: "Transferência para outro aparelho", nowMs: Date.now() }, `Transferência preparada para ${participant.name}.`)}>Novo aparelho</button>
                      <button className="button button--small button--danger" disabled={locked} onClick={() => run({ type: "REMOVE_PARTICIPANT", actor: { kind: "admin", uid: state.adminUid }, participantId: participant.id, reason: "Remoção administrativa", nowMs: Date.now() }, `${participant.name} foi removido(a).`)}>Remover</button>
                    </div>
                  </div>
                );
              })}
              {participants.length === 0 && <p className="muted">Nenhum participante ativo.</p>}
              <button className="button button--danger button--block" disabled={locked || participants.length === 0} onClick={() => run({ type: "RESET_SECTOR", actor: { kind: "admin", uid: state.adminUid }, sectorId, reason: "Reinicialização administrativa", nowMs: Date.now() }, `${SECTORS[sectorId].name} foi liberado para novo cadastro.`)}>Reiniciar setor</button>
            </div>
          </details>
        );
      })}
    </div>
  );
}
