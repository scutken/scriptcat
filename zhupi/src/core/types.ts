export type AnnotationKind = 'element' | 'region';
export type AnnotationStatus = 'open' | 'resolved';
export type ExportDetail = 'compact' | 'standard' | 'detailed';
export type ThemeMode = 'light' | 'dark';

export interface Category {
  id: string;
  name: string;
  color: string;
  builtin?: boolean;
}

export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrameworkInfo {
  framework: 'React' | 'Vue' | 'Svelte';
  componentName?: string;
  sourceFile?: string;
  lineNumber?: number;
  columnNumber?: number;
  hierarchy?: string[];
}

export interface ElementSnapshot {
  tagName: string;
  selector: string;
  xpath: string;
  id?: string;
  classes: string[];
  textPreview: string;
  contextHint?: string;
  attributes: Record<string, string>;
  outerHtmlSnippet: string;
  styles: Record<string, string>;
  framework?: FrameworkInfo;
}

export interface RegionElementItem {
  tagName: string;
  selector: string;
  textPreview: string;
  framework?: FrameworkInfo;
}

export interface RegionTarget {
  rect: RectBox;
  elements: RegionElementItem[];
}

export interface PageViewportInfo {
  width: number;
  height: number;
  scrollX: number;
  scrollY: number;
  dpr: number;
}

export interface Annotation {
  id: string;
  seq: number;
  kind: AnnotationKind;
  categoryId: string;
  note: string;
  status: AnnotationStatus;
  createdAt: number;
  updatedAt: number;
  pageUrl: string;
  pageTitle: string;
  viewport: PageViewportInfo;
  rect: RectBox;
  element?: ElementSnapshot;
  region?: RegionTarget;
}

export interface ZhupiSettings {
  /** 配置结构版本号：用于区分旧版持久化默认配置并执行一次性迁移 */
  settingsVersion?: number;
  categories: Category[];
  defaultCategoryId: string;
  exportDetail: ExportDetail;
  groupByCategory: boolean;
  clearAfterCopy: boolean;
  theme: ThemeMode;
  showLauncher: boolean;
}

export interface HostBridge {
  mode: 'extension' | 'userscript' | 'standalone';
  canCaptureScreenshot: boolean;
  copyText(text: string): Promise<boolean>;
  captureScreenshot?(): Promise<string | null>;
  updateBadge?(count: number, active: boolean): void;
}
