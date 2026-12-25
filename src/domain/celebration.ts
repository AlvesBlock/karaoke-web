/** The reveal animates a known score; it never generates an evaluation. */
export const REVEAL_MS = 2800;
export function revealScore(score: number, progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  if (p === 1) return score;
  return Math.min(Math.floor(score), Math.floor(score * (1 - (1 - p) ** 2.1)));
}
export function encouragement(score: number | null, participation = false) {
  if (participation) return { title: "Valeu pelo show!", message: "Parabéns por concluir a apresentação. Continue soltando a voz!", icon: "clap" };
  if (score === null)
    return { title: "Valeu pela apresentação!", message: "O importante é se divertir. Continue soltando a voz!", icon: "mic" };
  if (score >= 95)
    return { title: "Espetacular!", message: "Você brilhou no palco! Uma apresentação para celebrar.", icon: "trophy" };
  if (score >= 80)
    return { title: "Mandou muito bem!", message: "Parabéns pelo show! Continue encantando a plateia.", icon: "star" };
  if (score >= 60)
    return { title: "Muito bom!", message: "Palmas para você! Cada música é uma nova oportunidade de brilhar.", icon: "clap" };
  return { title: "É isso aí!", message: "Parabéns pela coragem de cantar. O palco é seu, continue praticando!", icon: "mic" };
}
