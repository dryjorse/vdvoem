/** В вебе системного экрана звонка нет. */
export async function setupCallKeep(_h: { onAnswer: (id: string) => void; onEnd: (id: string) => void; onShowIncoming: (id: string) => void }) {}
const noop = () => {};
export const callKeep = { incoming: noop, outgoing: noop, connected: noop, answered: noop, ended: noop, end: noop, toForeground: noop };
