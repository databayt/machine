// docs/marks — the line icons a card may carry. A department and its parts wear the same mark as in the chat's own selects
// (chat/department-select.tsx), and a ready request the one its file in kun names. A brand uses its logo instead (`/logos/<file>`).
import {
  ActivityIcon, AwardIcon, BadgeCheckIcon, BanknoteIcon, BookOpenIcon, BotIcon, BoxIcon, BriefcaseIcon, BugIcon, CalendarDaysIcon, CameraIcon, ChartColumnIcon, CheckCheckIcon,
  CircleDotIcon, ClapperboardIcon, ClipboardCheckIcon, ClockIcon, CodeXmlIcon, CoinsIcon, CompassIcon, CpuIcon, EyeIcon, FileSignatureIcon, FileTextIcon, FilmIcon, FlaskConicalIcon,
  FlagIcon, FolderGit2Icon, FolderIcon, GalleryHorizontalIcon, GaugeIcon, GlobeIcon, HandCoinsIcon, HandshakeIcon, HeadsetIcon, HeartPulseIcon, HourglassIcon, ImageIcon, ImagesIcon, InboxIcon,
  KeyRoundIcon, LanguagesIcon, LayersIcon, LayoutGridIcon, LayoutTemplateIcon, LibraryIcon, LifeBuoyIcon, LinkIcon, ListChecksIcon, ListTreeIcon, MailIcon, MegaphoneIcon, MessageSquareIcon,
  MessageSquareReplyIcon, MessagesSquareIcon, MicIcon, MicroscopeIcon, MonitorIcon, NotebookPenIcon, PackageCheckIcon, PackageIcon, PaletteIcon, PenLineIcon, PhoneCallIcon, PhoneIcon,
  PlayIcon, PlugIcon, PresentationIcon, ReceiptIcon, RefreshCwIcon, RouteIcon, ScaleIcon, ScanEyeIcon, ScissorsIcon, ScrollTextIcon, SearchIcon, SendIcon, ServerIcon, SettingsIcon,
  Share2Icon, ShieldCheckIcon, SirenIcon, SlidersHorizontalIcon, SmartphoneIcon, SparklesIcon, SplitIcon, SquareTerminalIcon, StethoscopeIcon, TrophyIcon, UserIcon, UserSearchIcon, UsersIcon,
  VideoIcon, WorkflowIcon, WrenchIcon,
} from "lucide-react"

/** Our chatbot's face, as on databayt.org (marketing's robot.png, redrawn so it takes the text's colour). */
function RobotIcon({ className }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 512 512" fill="currentColor" className={className} aria-hidden>
      <circle cx="256" cy="94" r="47" />
      <path d="M247 130h18v90h-18z" />
      <path fillRule="evenodd" d="M167 216h178a124 124 0 0 1 0 248H167a124 124 0 0 1 0-248zM158 296a44 44 0 1 0 0 88 44 44 0 0 0 0-88zm196 0a44 44 0 1 0 0 88 44 44 0 0 0 0-88z" />
    </svg>
  )
}

export const MARKS = {
  chat: RobotIcon, clock: ClockIcon, terminal: SquareTerminalIcon,
  Activity: ActivityIcon, Award: AwardIcon, BadgeCheck: BadgeCheckIcon, Banknote: BanknoteIcon, BookOpen: BookOpenIcon, Bot: BotIcon, Box: BoxIcon, Briefcase: BriefcaseIcon, Bug: BugIcon,
  CalendarDays: CalendarDaysIcon, Camera: CameraIcon, ChartColumn: ChartColumnIcon, CheckCheck: CheckCheckIcon, CircleDot: CircleDotIcon, Clapperboard: ClapperboardIcon,
  ClipboardCheck: ClipboardCheckIcon, CodeXml: CodeXmlIcon, Coins: CoinsIcon, Compass: CompassIcon, Cpu: CpuIcon, Eye: EyeIcon, FileSignature: FileSignatureIcon, FileText: FileTextIcon,
  Film: FilmIcon, FlaskConical: FlaskConicalIcon, Flag: FlagIcon, Folder: FolderIcon, FolderGit2: FolderGit2Icon, GalleryHorizontal: GalleryHorizontalIcon, Gauge: GaugeIcon, Globe: GlobeIcon,
  HandCoins: HandCoinsIcon, Handshake: HandshakeIcon, Headset: HeadsetIcon, HeartPulse: HeartPulseIcon, Hourglass: HourglassIcon, Image: ImageIcon, Images: ImagesIcon, Inbox: InboxIcon,
  KeyRound: KeyRoundIcon, Languages: LanguagesIcon, Layers: LayersIcon, LayoutGrid: LayoutGridIcon, LayoutTemplate: LayoutTemplateIcon, Library: LibraryIcon, LifeBuoy: LifeBuoyIcon, Link: LinkIcon,
  ListChecks: ListChecksIcon, ListTree: ListTreeIcon, Mail: MailIcon, Megaphone: MegaphoneIcon, MessageSquare: MessageSquareIcon, MessageSquareReply: MessageSquareReplyIcon,
  MessagesSquare: MessagesSquareIcon, Mic: MicIcon, Microscope: MicroscopeIcon, Monitor: MonitorIcon, NotebookPen: NotebookPenIcon, Package: PackageIcon, PackageCheck: PackageCheckIcon,
  Palette: PaletteIcon, PenLine: PenLineIcon, Phone: PhoneIcon, PhoneCall: PhoneCallIcon, Play: PlayIcon, Plug: PlugIcon, Presentation: PresentationIcon, Receipt: ReceiptIcon,
  RefreshCw: RefreshCwIcon, Route: RouteIcon, Scale: ScaleIcon, ScanEye: ScanEyeIcon, Scissors: ScissorsIcon, ScrollText: ScrollTextIcon, Search: SearchIcon, Send: SendIcon, Server: ServerIcon,
  Settings: SettingsIcon, Share2: Share2Icon, ShieldCheck: ShieldCheckIcon, Siren: SirenIcon, SlidersHorizontal: SlidersHorizontalIcon, Smartphone: SmartphoneIcon, Sparkles: SparklesIcon,
  Split: SplitIcon, Stethoscope: StethoscopeIcon, Trophy: TrophyIcon, User: UserIcon, UserSearch: UserSearchIcon, Users: UsersIcon, Video: VideoIcon, Workflow: WorkflowIcon, Wrench: WrenchIcon,
}
export type Mark = keyof typeof MARKS
