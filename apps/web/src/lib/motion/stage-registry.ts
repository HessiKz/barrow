/** Active page stage elements — newest last. */
const stages: HTMLElement[] = [];

export function registerStage(el: HTMLElement) {
  stages.push(el);
  return () => {
    const i = stages.indexOf(el);
    if (i >= 0) stages.splice(i, 1);
  };
}

export function getActiveStage(): HTMLElement | null {
  return stages[stages.length - 1] ?? null;
}
