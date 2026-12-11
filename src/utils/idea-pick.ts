export function ideaPickedMessage(name: string, hasDeparture: boolean, hasDates: boolean): string {
  const next = !hasDeparture ? "Dis-nous d'où tu pars." : !hasDates ? "Choisis tes dates." : "Clique sur « Voir mon voyage ».";
  return `« ${name} » est dans ta recherche. ${next}`;
}
