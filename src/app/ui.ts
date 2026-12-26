/** Every element the controller touches, looked up once. A missing one is a build error, not a silent no-op. */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names the element type
function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Missing #${id}`);
  return e as T;
}

export const ui = {
  app: el<HTMLElement>('app'),
  stage: el<HTMLCanvasElement>('stage'),
  intro: el<HTMLElement>('intro'),
  startCamera: el<HTMLButtonElement>('startCamera'),
  startDemo: el<HTMLButtonElement>('startDemo'),
  startMouse: el<HTMLButtonElement>('startMouse'),
  cameraNote: el<HTMLElement>('cameraNote'),
  cameraError: el<HTMLElement>('cameraError'),
  cameraErrorTitle: el<HTMLElement>('cameraErrorTitle'),
  cameraErrorBody: el<HTMLElement>('cameraErrorBody'),
  loading: el<HTMLElement>('loading'),
  caption: el<HTMLElement>('caption'),
  captionTitle: el<HTMLElement>('captionTitle'),
  captionText: el<HTMLElement>('captionText'),
  hint: el<HTMLElement>('hint'),
  hintGuide: el<HTMLButtonElement>('hintGuide'),
  bar: document.querySelector<HTMLElement>('.bar')!,
  demoControls: el<HTMLElement>('demoControls'),
  prevAct: el<HTMLButtonElement>('prevAct'),
  nextAct: el<HTMLButtonElement>('nextAct'),
  actLabel: el<HTMLElement>('actLabel'),
  mouseControls: el<HTMLElement>('mouseControls'),
  guideButton: el<HTMLButtonElement>('guideButton'),
  snapButton: el<HTMLButtonElement>('snapButton'),
  recordButton: el<HTMLButtonElement>('recordButton'),
  soundButton: el<HTMLButtonElement>('soundButton'),
  moreButton: el<HTMLButtonElement>('moreButton'),
  stopButton: el<HTMLButtonElement>('stopButton'),
  more: el<HTMLElement>('morePanel'),
  skeletonToggle: el<HTMLInputElement>('skeletonToggle'),
  previewToggle: el<HTMLInputElement>('previewToggle'),
  motionToggle: el<HTMLInputElement>('motionToggle'),
  helpButton: el<HTMLButtonElement>('helpButton'),
  diagButton: el<HTMLButtonElement>('diagButton'),
  guide: el<HTMLDialogElement>('guide'),
  guideList: el<HTMLUListElement>('guideList'),
  help: el<HTMLDialogElement>('help'),
  diagnostics: el<HTMLElement>('diagnostics'),
  diagText: el<HTMLElement>('diagText'),
  toast: el<HTMLElement>('toast'),
  announce: el<HTMLElement>('announce'),
};
