import type {
  ChangeEventHandler,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from "react";

export type Category = "Prepared meals" | "Bakery" | "Produce";
export type Area =
  | "Indiranagar"
  | "Koramangala"
  | "Jayanagar"
  | "HSR Layout"
  | "Whitefield"
  | "Malleshwaram";
export type PickupWindow = 30 | 60 | 90 | 120 | 180 | 240;
export type OfferState =
  | "open"
  | "reserved"
  | "collected"
  | "withdrawn"
  | "expired";
export type OfferAction = "reserve" | "release" | "collect" | "withdraw";
export type BoardPage = "board" | "pickups" | "impact";
export type ActiveDialog =
  | { kind: "new" }
  | { kind: "details"; offer: BoardOffer }
  | null;

export interface OfferRecord {
  id: number;
  title: string;
  category: Category;
  donor: string;
  area: Area;
  pickup: string;
  notes: string;
  portions: number;
  deadline: number;
  owner: string;
  claimant: string | null;
  state: Exclude<OfferState, "expired">;
  code: string;
  attempts: number;
  retry_at: number;
  collected_at: number | null;
  sample: boolean;
}

export interface BoardOffer {
  id: number;
  title: string;
  category: Category;
  area: Area;
  donor: string;
  portions: number;
  deadline: number;
  state: OfferState;
  notes: string;
  sample: boolean;
  mine: boolean;
  claimed: boolean;
  pickup?: string | undefined;
  code?: string | undefined;
}

export interface ImpactMetric {
  rescues: number;
  portions: number;
}

export interface BoardResponse {
  offers: BoardOffer[];
  impact: {
    community: ImpactMetric;
    sample: ImpactMetric;
  };
  areas: Area[];
  categories: Category[];
  windows: PickupWindow[];
  now: number;
  geminiAvailable: boolean;
}

export interface OfferFields {
  title: string;
  category: Category;
  donor: string;
  area: Area;
  pickup: string;
  notes: string;
  portions: number;
  minutes: PickupWindow;
}

export type DraftValues = Record<keyof OfferFields, string>;

export interface DraftSuggestion {
  key: keyof OfferFields;
  label: string;
  quote: string;
}

export interface CreateOfferRequest extends OfferFields {
  requestId: string;
}

export interface CreateOfferResponse {
  id: number;
}

export interface ParseRequest {
  note: string;
  reader: "local" | "gemini";
}

export type ParsedFields = {
  [Key in keyof OfferFields]?: OfferFields[Key] | undefined;
};

export interface ParseResponse {
  fields: ParsedFields;
  evidence: Partial<Record<keyof OfferFields, string | undefined>>;
  classification: {
    label: Category | "Review";
    example?: string | undefined;
  };
  review: string[];
  reader: "local" | "gemini";
  notice: string;
}

export interface OfferActionRequest {
  code?: string;
}

export interface ApiErrorEnvelope {
  error: string;
}

export interface ApiSuccess {
  ok: true;
}

export interface ListingCardProps {
  offer: BoardOffer;
  page: "board" | "pickups";
  onSelect: (offer: BoardOffer) => void;
}

export interface ListingFormProps {
  board: BoardResponse;
  onComplete: (message: string) => void;
}

export interface DraftControlsProps {
  board: BoardResponse;
  draft: {
    values: Record<keyof OfferFields, string>;
    updateField: (key: keyof OfferFields, value: string) => void;
    note: string;
    setNote: (value: string) => void;
    reader: "local" | "gemini";
    setReader: (value: "local" | "gemini") => void;
    suggestions: DraftSuggestion[];
    review: string;
    busy: boolean;
    extract: () => Promise<void>;
    example: string;
  };
}

export interface EvidenceListProps {
  suggestions: DraftSuggestion[];
}

export interface EvidenceItemProps {
  label: string;
  quote: string;
}

export interface ListingDetailsProps {
  offer: BoardOffer;
  onComplete: (message: string) => void;
}

export interface ErrorBoundaryProps {
  children: ReactNode;
}

export interface ErrorBoundaryState {
  failed: boolean;
}

export interface DialogProps {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

export interface BoardFiltersProps {
  board: BoardResponse | null;
  area: Area | "";
  onArea: (value: Area | "") => void;
  hidden: boolean;
}

export interface CategoryFiltersProps {
  categories: readonly Category[];
  category: Category | "";
  hidden: boolean;
  onCategory: (value: Category | "") => void;
}

export interface ImpactPanelProps {
  community: ImpactMetric;
  sample: ImpactMetric;
}

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export interface FieldProps {
  label: string;
  children: ReactNode;
}

export interface TextControlProps {
  label: string;
  value?: string;
  onValue?: (value: string) => void;
  multiline?: boolean;
  required?: boolean;
  maxLength?: number;
  minLength?: number;
  rows?: number;
  type?: string;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  inputMode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  pattern?: string;
  autoComplete?: string;
  name?: string;
}

export interface SelectControlProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: readonly string[];
  placeholder: string;
  onChange?: ChangeEventHandler<HTMLSelectElement>;
}

export interface MetricProps {
  value: number;
  label: string;
}

export interface ListingInformationProps {
  offer: BoardOffer;
}

export interface DetailPairProps {
  label: string;
  value: string;
}

export interface HandoverCodeProps {
  sample: boolean;
  code: string;
}

export interface HandoverFormProps {
  offer: BoardOffer;
  busy: boolean;
  onCollect: (code: string) => void;
}

export interface ActionButtonsProps {
  offer: BoardOffer;
  busy: boolean;
  confirming: boolean;
  onReserve: () => void;
  onRelease: () => void;
  onWithdraw: () => void;
  onConfirm: () => void;
  onKeep: () => void;
}

export interface WithdrawConfirmationProps {
  busy: boolean;
  onConfirm: () => void;
  onKeep: () => void;
}

export interface HeroProps {
  onPost: () => void;
  disabled: boolean;
  hidden: boolean;
}

export interface NetworkNoticeProps {
  error: string;
  message: string;
  onRetry: () => void;
}

export interface BoardContentProps {
  board: BoardResponse | null;
  error: string;
  page: BoardPage;
  offers: BoardOffer[];
  area: Area | "";
  category: Category | "";
  onReset: () => void;
  onPost: () => void;
  onSelect: (offer: BoardOffer) => void;
}

export interface WorkspaceProps extends BoardContentProps {
  loading: boolean;
  description: string;
  onArea: (value: Area | "") => void;
  onCategory: (value: Category | "") => void;
}

export interface AppFrameProps {
  page: BoardPage;
  children: ReactNode;
  dialog: ReactNode;
}

export interface SiteHeaderProps {
  page: BoardPage;
}

export interface ActiveDialogProps {
  dialog: ActiveDialog;
  board: BoardResponse | null;
  onClose: () => void;
  onComplete: (message: string) => Promise<void>;
}
