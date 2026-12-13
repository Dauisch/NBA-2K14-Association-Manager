// Einheitliche Linien-Icons (Lucide, ISC-Lizenz) statt Emojis. `Icon` nimmt einen Namen oder ein altes Emoji (z. B. aus Spielständen).
import type { JSX } from 'preact';
import {
  House, Mail, Users, ClipboardList, Dumbbell, Stethoscope, CalendarDays, Trophy, ChartColumn, ArrowLeftRight, PenLine, Telescope, UserCog, Wallet,
  Landmark, Mic, ScrollText, Wrench, CircleHelp, Settings, Globe, Pause, FastForward, Zap, Gamepad2, Timer, Flame, Briefcase, Target, Building2,
  Repeat, Star, CircleCheck, TrendingUp, Handshake, RefreshCw, Shirt, Swords, Sprout, TriangleAlert, Shield, MessageSquare, Plane, Lock, ArrowDown,
  ArrowUp, Medal, CircleX, Hand, Plus, Ambulance, Coins, Sparkles, Megaphone, NotebookPen, BicepsFlexed, Scissors, Lightbulb, Search, Phone,
  Palmtree, Ruler, Ban, Save, Dices, Heart, Smile, Frown, Meh, Laugh, Angry, Hammer, BookOpen, Send, GraduationCap, Volume2, Pencil, Tag, Newspaper,
  Map, Banknote, Ticket, Popcorn, Clapperboard, Flag, Skull, Calculator, MessageCircle, Scale, Square, Axe, Smartphone, OctagonX, Compass, Hourglass,
  BatteryMedium, Bandage, ShoppingCart, User, Trash2, FolderOpen, Play, SkipForward, Menu, Crown, Activity, Eye, Clock, Bell, Snail, Rocket, Award,
  Undo2, Ellipsis, HeartPulse, Info, RotateCcw, Video, Bot, Gauge, VolumeX, X, Check, ChevronRight, ChevronLeft, ArrowLeft, Download, Upload, Maximize2, Minimize2, Image,
  type LucideIcon,
} from 'lucide-preact';

/** Eigenes Basketball-Icon im Lucide-Stil */
const Ball: LucideIcon = ((p: { size?: number; class?: string; strokeWidth?: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={p.size ?? 24} height={p.size ?? 24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={p.strokeWidth ?? 2} stroke-linecap="round" stroke-linejoin="round" class={p.class}>
    <circle cx="12" cy="12" r="10" /><path d="M2 12h20" /><path d="M12 2v20" /><path d="M5 4.9a10 10 0 0 1 0 14.2" /><path d="M19 4.9a10 10 0 0 0 0 14.2" />
  </svg>)) as unknown as LucideIcon;

export const ICONS = {
  home: House, mail: Mail, users: Users, tactics: ClipboardList, training: Dumbbell, medical: Stethoscope, calendar: CalendarDays, trophy: Trophy,
  stats: ChartColumn, transfer: ArrowLeftRight, contract: ScrollText, scout: Telescope, staff: UserCog, money: Wallet, board: Landmark, mic: Mic,
  history: ScrollText, tools: Wrench, help: CircleHelp, settings: Settings, globe: Globe, pause: Pause, fast: FastForward, zap: Zap, game: Gamepad2,
  timer: Timer, fire: Flame, briefcase: Briefcase, target: Target, arena: Building2, repeat: Repeat, star: Star, check: CircleCheck, image: Image, trend: TrendingUp,
  deal: Handshake, swap: RefreshCw, shirt: Shirt, versus: Swords, sprout: Sprout, warn: TriangleAlert, shield: Shield, talk: MessageSquare, plane: Plane,
  lock: Lock, down: ArrowDown, up: ArrowUp, medal: Medal, x: CircleX, hand: Hand, plus: Plus, injury: Ambulance, coins: Coins, sparkle: Sparkles,
  megaphone: Megaphone, note: NotebookPen, strong: BicepsFlexed, cut: Scissors, idea: Lightbulb, search: Search, phone: Phone, holiday: Palmtree,
  ruler: Ruler, ban: Ban, save: Save, dice: Dices, heart: Heart, smile: Smile, frown: Frown, meh: Meh, laugh: Laugh, angry: Angry, hammer: Hammer,
  book: BookOpen, send: Send, school: GraduationCap, sound: Volume2, mute: VolumeX, pencil: Pencil, tag: Tag, news: Newspaper, map: Map, cash: Banknote,
  ticket: Ticket, food: Popcorn, film: Clapperboard, flag: Flag, skull: Skull, calc: Calculator, chat: MessageCircle, scale: Scale, card: Square, axe: Axe,
  phone2: Smartphone, stop: OctagonX, compass: Compass, hourglass: Hourglass, battery: BatteryMedium, bandage: Bandage, cart: ShoppingCart, user: User,
  trash: Trash2, folder: FolderOpen, play: Play, skip: SkipForward, menu: Menu, crown: Crown, activity: Activity, eye: Eye, clock: Clock, bell: Bell,
  slow: Snail, rocket: Rocket, award: Award, undo: Undo2, more: Ellipsis, pulse: HeartPulse, info: Info, replay: RotateCcw, video: Video, bot: Bot,
  gauge: Gauge, close: X, ok: Check, next: ChevronRight, prev: ChevronLeft, back: ArrowLeft, download: Download, upload: Upload, ball: Ball, maximize: Maximize2, minimize: Minimize2,
} satisfies Record<string, LucideIcon>;
export type IconName = keyof typeof ICONS;

/** Altes Emoji → Icon (für gespeicherte Nachrichten/News und Datenfelder) */
export const EMOJI_ICON: Record<string, IconName> = {
  '🏠': 'home', '✉': 'mail', '📨': 'mail', '👥': 'users', '📋': 'tactics', '🏋': 'training', '🩺': 'medical', '📅': 'calendar', '🗓': 'calendar', '🏆': 'trophy',
  '📊': 'stats', '🔄': 'transfer', '🔁': 'repeat', '✍': 'contract', '📝': 'note', '🔭': 'scout', '🧑‍💼': 'staff', '🕴': 'staff', '💰': 'money', '🏛': 'board',
  '🎤': 'mic', '📜': 'history', '🛠': 'tools', '❓': 'help', '⚙': 'settings', '🌍': 'globe', '🌐': 'globe', '⏸': 'pause', '⏩': 'fast', '⏭': 'skip',
  '⚡': 'zap', '🎮': 'game', '⏱': 'timer', '⏰': 'clock', '⏳': 'hourglass', '🔥': 'fire', '💼': 'briefcase', '🎯': 'target', '🏀': 'ball', '🏟': 'arena',
  '⭐': 'star', '🌟': 'star', '✨': 'sparkle', '✅': 'check', '✔': 'ok', '📈': 'trend', '🤝': 'deal', '👕': 'shirt', '⚔': 'versus', '🌱': 'sprout',
  '⚠': 'warn', '🛡': 'shield', '🗣': 'talk', '💬': 'chat', '✈': 'plane', '🔒': 'lock', '⬇': 'down', '⬆': 'up', '🏅': 'medal', '🥇': 'medal',
  '🥈': 'medal', '🥉': 'medal', '❌': 'x', '✗': 'x', '👋': 'hand', '👏': 'hand', '✚': 'plus', '➕': 'plus', '🚑': 'injury', '🩹': 'bandage',
  '🔮': 'sparkle', '📣': 'megaphone', '💪': 'strong', '✂': 'cut', '💡': 'idea', '🔎': 'search', '🔍': 'search', '📞': 'phone', '📱': 'phone2',
  '🌴': 'holiday', '📏': 'ruler', '🚫': 'ban', '⛔': 'ban', '💾': 'save', '🎲': 'dice', '❤': 'heart', '♥': 'heart', '😄': 'laugh', '😂': 'laugh',
  '🙂': 'smile', '😐': 'meh', '🙁': 'frown', '😩': 'frown', '😠': 'angry', '😤': 'angry', '😈': 'angry', '📖': 'book', '🎓': 'school', '🔊': 'sound',
  '✏': 'pencil', '🏷': 'tag', '📰': 'news', '🗺': 'map', '💸': 'cash', '🎟': 'ticket', '🍿': 'food', '🎬': 'film', '🏳': 'flag', '☠': 'skull',
  '🧮': 'calc', '⚖': 'scale', '🟨': 'card', '🧘': 'pulse', '🪓': 'axe', '🧭': 'compass', '🔋': 'battery', '🛒': 'cart', '👤': 'user', '🗑': 'trash',
  '📂': 'folder', '▶': 'play', '☰': 'menu', '🐢': 'slow', '🎱': 'dice', '🔧': 'tools', '🏁': 'flag', '👑': 'crown', '🧑': 'user', '📺': 'video',
};

const EMOJI_RE = /(?:[\u{1F1E6}-\u{1F1FF}]{2})|(?:[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{23E9}-\u{23FA}\u{25B6}\u{2B06}\u{2B07}](?:\u{FE0F})?(?:\u{200D}[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}](?:\u{FE0F})?)*)/gu;
const KEEP = new Set(['★', '☆', '✓', '✕', '✗']);

/** Entfernt Emojis aus Texten (alte Spielstände, Nachrichten); typografische Zeichen wie ★ ✓ bleiben. */
export function clean(text: string): string {
  if (!text) return text;
  return text.replace(EMOJI_RE, m => KEEP.has(m) ? m : '').replace(/^\s+/, '').replace(/ {2,}/g, ' ');
}

/** Erstes Emoji eines Textes als Icon-Name (z. B. für Nachrichten-Betreffe aus alten Spielständen) */
export function leadingIcon(text: string): IconName | undefined {
  const m = text?.trimStart().match(EMOJI_RE);
  if (!m || text.trimStart().indexOf(m[0]) !== 0) return undefined;
  return EMOJI_ICON[m[0].replace(/\u{FE0F}/gu, '')];
}

export function Icon({ n, e, size = 16, class: cls, style, title }: { n?: IconName; e?: string; size?: number; class?: string; style?: JSX.CSSProperties; title?: string }) {
  const name = n ?? (e ? (EMOJI_ICON[e.replace(/\u{FE0F}/gu, '')] ?? (e in ICONS ? e as IconName : undefined)) : undefined);
  if (!name) return null;
  const C = ICONS[name];
  return <span class={`ic${cls ? ' ' + cls : ''}`} style={style} title={title} aria-hidden={title ? undefined : true}><C size={size} strokeWidth={1.75} /></span>;
}
