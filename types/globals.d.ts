// Types for the type check (npm run typecheck: tsc over the app's JavaScript, nothing is built from it).
// The app is classic scripts in one global scope; these are the names that come from outside them.

// Bundled libraries (app/vendor), loaded by <script> before the app
declare const docx: any;
declare const mammoth: any;
declare const Papa: any;

interface Window {
  TA_CANVAS: { version: string; released: string; doi?: string; conceptDoi?: string; [k: string]: any };
  taReady?: boolean;
  TA_DEMO?: Record<string, any>; // the demo project per language (app/demo/demo-{ja,en}.js, loaded in ?demo)
}

// A change to one stored record (saveChange, applyOps): put a whole record, or delete one by id; the project record is
// { store: 'meta', put }.
type Op = { store: string; put?: any; del?: string };
// What a log entry says, in message keys (logEntry in core.js adds id, time and researcher)
type EntryInput = {
  category: string; ak: string; ap?: object; dk?: string | null; dp?: object; action?: string; detail?: string;
  from?: string; to?: string; ft?: string | null; reason?: string; ctx?: object | null; snapshot?: object | null;
  linkedLogId?: string | null; id?: string; ts?: number;
};

// The app reads form controls through getElementById / querySelector, which TypeScript types as HTMLElement / Element.
// Rather than cast at every call, the controls' own properties are declared here (they exist on every element the app
// reads them from). What the check is for: names that do not exist, wrong numbers of arguments, misspelt properties.
interface Element {
  value: any;
  checked: boolean;
  disabled: boolean;
  files: FileList | null;
  select(): void;
  selectionStart: number | null;
  selectionEnd: number | null;
  setSelectionRange(start: number, end: number, direction?: 'forward' | 'backward' | 'none'): void;
  open: boolean;
  placeholder: string;
  type: string;
  rows: number;
  dataset: DOMStringMap;
  focus(options?: FocusOptions): void;
  blur(): void;
  click(): void;
  offsetHeight: number;
  offsetWidth: number;
  offsetTop: number;
  innerText: string;
  title: string;
  onclick: ((this: GlobalEventHandlers, ev: MouseEvent) => any) | null;
  onchange: ((this: GlobalEventHandlers, ev: Event) => any) | null;
  onkeydown: ((this: GlobalEventHandlers, ev: KeyboardEvent) => any) | null;
}
interface EventTarget {
  closest(selectors: string): any;
  value: any;
  tagName: string;
  dataset: DOMStringMap;
  checked: boolean;
  files: FileList | null;
}
