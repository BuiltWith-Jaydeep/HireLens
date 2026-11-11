// The ONE place icons come from (docs/design.md §6, docs/rules.md rule 22).
//
// Lucide only, stroke 1.75, sizes 16 / 20 / 24 (plus 12 inside badges and chips only). Each icon is the Lucide glyph
// wrapped so the stroke is fixed and the size type only accepts the three sizes —
// a 15 or an 18 is a type error, not a review comment. Nothing outside this file
// imports from "lucide-react" (ESLint no-restricted-imports).
//
// Two drawings stay as hand-written SVG because Lucide has no brand marks: the
// logo (VectorWordmark, LensGate, intro) and the Instagram / GitHub glyphs in the
// footer. Mark them  token-ok: <reason>  so the token check lets them through.

import type { ComponentType } from "react";
import type { LucideProps } from "lucide-react";
import {
  LayoutDashboard,
  Briefcase,
  FileText,
  Bell,
  BellRing,
  User,
  Users,
  BarChart3,
  Search,
  Activity,
  MapPin,
  Plus,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  ChevronDown,
  Check,
  X,
  Upload,
  Download,
  Pencil,
  Trash2,
  LogOut,
  Menu,
  Clock,
  Star,
  Building2,
  Mail,
  Phone,
  Link,
  GripVertical,
  Filter,
  TrendingUp,
  UserPlus,
  Eye,
  Inbox,
  CircleAlert,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  CircleCheck,
  Lock,
  ArrowUp,
  ArrowDown,
  Copy,
  KeyRound,
  Ban,
  RotateCcw,
  Workflow,
  Keyboard,
  ListChecks,
  Target,
  UserCheck,
  UserX,
  Info,
  Save,
  Send,
  ClipboardCheck,
  ClipboardPaste,
  FileSpreadsheet,
  MessagesSquare,
  ScanText,
  ScrollText,
  Layers,
  Tags,
  Globe,
  MailCheck,
  Hourglass,
  Flag,
  Crown,
  EyeOff,
  CircleX,
  Volume2,
  VolumeX,
  ChevronsRight,
  Hand,
  CircleHelp,
} from "lucide-react";

/** 12 is for an icon inside a badge or chip only (UI polish Phase 5); everything else is 16, 20 or 24. */
type IconSize = 12 | 16 | 20 | 24;
export type IconProps = Omit<LucideProps, "size" | "strokeWidth" | "absoluteStrokeWidth"> & {
  /** 16, 20 or 24 (12 only inside a badge or chip). Omit it when a size class (h-4 w-4) sizes the icon. */
  size?: IconSize;
};

// The stroke every icon is drawn with.
const STROKE = 1.75;

function icon(Glyph: ComponentType<LucideProps>, name: string): ComponentType<IconProps> {
  const Icon = ({ size, ...rest }: IconProps) => <Glyph size={size ?? 24} strokeWidth={STROKE} {...rest} />;
  Icon.displayName = name;
  return Icon;
}

export const DashboardIcon = icon(LayoutDashboard, "DashboardIcon");
export const BriefcaseIcon = icon(Briefcase, "BriefcaseIcon");
export const FileTextIcon = icon(FileText, "FileTextIcon");
export const BellIcon = icon(Bell, "BellIcon");
export const BellRingIcon = icon(BellRing, "BellRingIcon");
export const UserIcon = icon(User, "UserIcon");
export const UsersIcon = icon(Users, "UsersIcon");
export const ChartIcon = icon(BarChart3, "ChartIcon");
export const SearchIcon = icon(Search, "SearchIcon");
export const ActivityIcon = icon(Activity, "ActivityIcon");
export const MapPinIcon = icon(MapPin, "MapPinIcon");
export const PlusIcon = icon(Plus, "PlusIcon");
export const ArrowLeftIcon = icon(ArrowLeft, "ArrowLeftIcon");
export const ArrowRightIcon = icon(ArrowRight, "ArrowRightIcon");
export const ChevronRightIcon = icon(ChevronRight, "ChevronRightIcon");
export const ChevronDownIcon = icon(ChevronDown, "ChevronDownIcon");
export const CheckIcon = icon(Check, "CheckIcon");
export const XIcon = icon(X, "XIcon");
export const UploadIcon = icon(Upload, "UploadIcon");
export const DownloadIcon = icon(Download, "DownloadIcon");
export const PencilIcon = icon(Pencil, "PencilIcon");
export const TrashIcon = icon(Trash2, "TrashIcon");
export const LogOutIcon = icon(LogOut, "LogOutIcon");
export const MenuIcon = icon(Menu, "MenuIcon");
export const ClockIcon = icon(Clock, "ClockIcon");
export const StarIcon = icon(Star, "StarIcon");
export const BuildingIcon = icon(Building2, "BuildingIcon");
export const MailIcon = icon(Mail, "MailIcon");
export const PhoneIcon = icon(Phone, "PhoneIcon");
export const LinkIcon = icon(Link, "LinkIcon");
export const GripIcon = icon(GripVertical, "GripIcon");
export const FilterIcon = icon(Filter, "FilterIcon");
export const TrendingUpIcon = icon(TrendingUp, "TrendingUpIcon");
export const UserPlusIcon = icon(UserPlus, "UserPlusIcon");
export const EyeIcon = icon(Eye, "EyeIcon");
export const InboxIcon = icon(Inbox, "InboxIcon");
export const AlertIcon = icon(CircleAlert, "AlertIcon");
export const ShieldIcon = icon(ShieldCheck, "ShieldIcon");
export const SparklesIcon = icon(Sparkles, "SparklesIcon");
export const WarningIcon = icon(TriangleAlert, "WarningIcon");
export const CheckCircleIcon = icon(CircleCheck, "CheckCircleIcon");
export const LockIcon = icon(Lock, "LockIcon");
export const ArrowUpIcon = icon(ArrowUp, "ArrowUpIcon");
export const ArrowDownIcon = icon(ArrowDown, "ArrowDownIcon");
export const CopyIcon = icon(Copy, "CopyIcon");
export const KeyIcon = icon(KeyRound, "KeyIcon");
export const BanIcon = icon(Ban, "BanIcon");
export const UndoIcon = icon(RotateCcw, "UndoIcon");
export const PipelineIcon = icon(Workflow, "PipelineIcon");
export const KeyboardIcon = icon(Keyboard, "KeyboardIcon");
export const ListChecksIcon = icon(ListChecks, "ListChecksIcon");
export const TargetIcon = icon(Target, "TargetIcon");
export const UserCheckIcon = icon(UserCheck, "UserCheckIcon");
export const UserXIcon = icon(UserX, "UserXIcon");
export const InfoIcon = icon(Info, "InfoIcon");
export const SaveIcon = icon(Save, "SaveIcon");
export const SendIcon = icon(Send, "SendIcon");
export const ExamIcon = icon(ClipboardCheck, "ExamIcon");
export const ClipboardPasteIcon = icon(ClipboardPaste, "ClipboardPasteIcon");
export const SpreadsheetIcon = icon(FileSpreadsheet, "SpreadsheetIcon");
export const ChatIcon = icon(MessagesSquare, "ChatIcon");
export const ScanIcon = icon(ScanText, "ScanIcon");
export const AuditIcon = icon(ScrollText, "AuditIcon");
export const TemplateIcon = icon(Layers, "TemplateIcon");
export const TagIcon = icon(Tags, "TagIcon");
export const GlobeIcon = icon(Globe, "GlobeIcon");
export const MailCheckIcon = icon(MailCheck, "MailCheckIcon");
export const HourglassIcon = icon(Hourglass, "HourglassIcon");
export const FlagIcon = icon(Flag, "FlagIcon");
export const CrownIcon = icon(Crown, "CrownIcon");
export const EyeOffIcon = icon(EyeOff, "EyeOffIcon");
export const XCircleIcon = icon(CircleX, "XCircleIcon");
export const VolumeOnIcon = icon(Volume2, "VolumeOnIcon");
export const VolumeOffIcon = icon(VolumeX, "VolumeOffIcon");
export const ChevronsRightIcon = icon(ChevronsRight, "ChevronsRightIcon");
export const HandIcon = icon(Hand, "HandIcon");
export const HelpIcon = icon(CircleHelp, "HelpIcon");
