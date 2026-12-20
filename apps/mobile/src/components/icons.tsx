import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

type P = { size?: number; color?: string; width?: number };

const Stroke = ({ size = 22, color = colors.text, width = 2, children }: P & { children: React.ReactNode }) => (
  <Svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={width}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {children}
  </Svg>
);

export const HEART_PATH =
  'M12 21s-7.5-4.6-9.5-9.2C1.2 8.6 3.3 5 6.8 5c2 0 3.6 1.1 4.2 2.6h2C13.6 6.1 15.2 5 17.2 5c3.5 0 5.6 3.6 4.3 6.8C19.5 16.4 12 21 12 21z';

export const HeartFill = ({ size = 22, color = colors.accent }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <Path d={HEART_PATH} fill={color} />
  </Svg>
);
export const IconBack = (p: P) => (
  <Stroke {...p} width={2.2}>
    <Path d="M15 5l-7 7 7 7" />
  </Stroke>
);
export const IconChevron = (p: P) => (
  <Stroke {...p} width={2.4}>
    <Path d="M9 5l7 7-7 7" />
  </Stroke>
);
export const IconCheck = (p: P) => (
  <Stroke {...p} width={2.4}>
    <Path d="M5 12l5 5 9-10" />
  </Stroke>
);
export const IconHome = (p: P) => (
  <Stroke {...p}>
    <Path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z" />
  </Stroke>
);
export const IconPlay = (p: P) => (
  <Stroke {...p}>
    <Rect x={3} y={5} width={18} height={13} rx={3} />
    <Path d="M10.5 9.2l4 2.3-4 2.3z" />
  </Stroke>
);
export const IconChat = (p: P) => (
  <Stroke {...p}>
    <Path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z" />
  </Stroke>
);
export const IconGame = (p: P) => (
  <Stroke {...p}>
    <Path d="M7 8h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.8L14.5 14h-5l-1.1 1.8A3 3 0 0 1 3 13v-1a4 4 0 0 1 4-4z" />
    <Path d="M8 10.5v3M6.5 12h3" />
  </Stroke>
);
export const IconWidgets = (p: P) => (
  <Stroke {...p}>
    <Rect x={4} y={4} width={7} height={7} rx={2} />
    <Rect x={13} y={4} width={7} height={7} rx={2} />
    <Rect x={4} y={13} width={16} height={7} rx={2} />
  </Stroke>
);
export const IconShare = (p: P) => (
  <Stroke {...p} width={2.2}>
    <Path d="M12 3v12M7 8l5-5 5 5M5 14v5h14v-5" />
  </Stroke>
);
export const IconCopy = (p: P) => (
  <Stroke {...p}>
    <Rect x={8} y={8} width={12} height={12} rx={3} />
    <Path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </Stroke>
);
export const IconLink = (p: P) => (
  <Stroke {...p}>
    <Path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <Path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </Stroke>
);
export const IconUpload = (p: P) => (
  <Stroke {...p}>
    <Path d="M12 15V4" />
    <Path d="M7.5 8.5 12 4l4.5 4.5" />
    <Path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
  </Stroke>
);
export const IconSend = (p: P) => (
  <Stroke {...p} width={2.2}>
    <Path d="M4 12l16-8-6 16-2.5-6.5z" />
  </Stroke>
);
export const IconQuestion = (p: P) => (
  <Stroke {...p} width={2.4}>
    <Circle cx={12} cy={12} r={9} />
    <Path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01" />
  </Stroke>
);
export const IconPhone = (p: P) => (
  <Stroke {...p}>
    <Rect x={6} y={2} width={12} height={20} rx={3} />
    <Path d="M11 18h2" />
  </Stroke>
);
export const IconCalendar = (p: P) => (
  <Stroke {...p}>
    <Rect x={3} y={5} width={18} height={16} rx={3} />
    <Path d="M3 10h18M8 3v4M16 3v4" />
  </Stroke>
);
export const IconReply = (p: P) => (
  <Stroke {...p}>
    <Path d="M10 8L4 13l6 5" />
    <Path d="M4 13h10a6 6 0 016 6v1" />
  </Stroke>
);
export const IconEdit = (p: P) => (
  <Stroke {...p}>
    <Path d="M4 20h4L19 9a2.8 2.8 0 00-4-4L4 16v4z" />
    <Path d="M13.5 6.5l4 4" />
  </Stroke>
);
export const IconTrash = (p: P) => (
  <Stroke {...p}>
    <Path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3" />
  </Stroke>
);
export const IconClose = (p: P) => (
  <Stroke {...p} width={2.4}>
    <Path d="M6 6l12 12M18 6L6 18" />
  </Stroke>
);
/** Одна или две галочки: доставлено / прочитано. */
export const IconTicks = ({ size = 16, color = colors.text, read }: P & { read?: boolean }) => (
  <Svg width={size * 1.4} height={size} viewBox="0 0 22 16" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <Path d="M1.5 8.5l4 4 8-9" />
    {read && <Path d="M9.5 12.5l8-9" />}
  </Svg>
);
export const IconClip = (p: P) => (
  <Stroke {...p}>
    <Path d="M20 11.5l-7.8 7.8a5 5 0 01-7.1-7.1l8.2-8.2a3.3 3.3 0 014.7 4.7l-8.2 8.2a1.7 1.7 0 01-2.4-2.4l7.5-7.5" />
  </Stroke>
);
export const IconMic = (p: P) => (
  <Stroke {...p}>
    <Rect x={9} y={3} width={6} height={11} rx={3} />
    <Path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" />
  </Stroke>
);
export const IconImage = (p: P) => (
  <Stroke {...p}>
    <Rect x={3} y={4} width={18} height={16} rx={3} />
    <Circle cx={9} cy={9.5} r={1.8} />
    <Path d="M21 16l-5-5-9 9" />
  </Stroke>
);
export const IconCamera = (p: P) => (
  <Stroke {...p}>
    <Path d="M4 8h3l2-3h6l2 3h3a1 1 0 011 1v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9a1 1 0 011-1z" />
    <Circle cx={12} cy={13} r={3.5} />
  </Stroke>
);
export const IconFile = (p: P) => (
  <Stroke {...p}>
    <Path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" />
    <Path d="M14 3v5h5" />
  </Stroke>
);
export const IconMusic = (p: P) => (
  <Stroke {...p}>
    <Path d="M9 18V6l11-2v12" />
    <Circle cx={6.5} cy={18} r={2.5} />
    <Circle cx={17.5} cy={16} r={2.5} />
  </Stroke>
);
export const IconDownload = (p: P) => (
  <Stroke {...p}>
    <Path d="M12 4v11" />
    <Path d="M7.5 10.5L12 15l4.5-4.5" />
    <Path d="M4 17v1a2 2 0 002 2h12a2 2 0 002-2v-1" />
  </Stroke>
);
/** Сплошные значки для круглых кнопок плеера. */
export const IconPlayFill = ({ size = 22, color = colors.text }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <Path d="M8 5.5v13a1 1 0 001.5.86l10.5-6.5a1 1 0 000-1.72L9.5 4.64A1 1 0 008 5.5z" fill={color} />
  </Svg>
);
export const IconPauseFill = ({ size = 22, color = colors.text }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <Rect x={6} y={5} width={4.2} height={14} rx={1.4} fill={color} />
    <Rect x={13.8} y={5} width={4.2} height={14} rx={1.4} fill={color} />
  </Svg>
);
