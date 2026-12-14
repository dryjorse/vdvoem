/** Дизайн-система «Тёплый закат». Без серых поверхностей. */
export const colors = {
  bg: '#FFF6F0',
  surface: '#FFFFFF',
  text: '#3A1D3F',
  textSecondary: '#7A4E5C',
  textMuted: '#6B3A48',
  accent: '#D63A62',
  accentDeep: '#A8246E',
  link: '#B8296E',
  coral: '#FF7A59',
  honey: '#FFB547',
  lilac: '#C9A7FF',
  gold: '#FFD27A',
  glow: '#FFD3C2',
  border: '#F2D4CB',
  chipBorder: '#F7E0D8',
  soft: '#FFE9DF',
  pink: '#FFE9EE',
  toast: '#2B1230',
  online: '#3BB273',
} as const;

export const gradients = {
  accent: ['#D63A62', '#A8246E'] as const,
  me: ['#FFB547', '#FF7A59'] as const,
  partner: ['#C9A7FF', '#FF7AA8'] as const,
  watch: ['#FFE7DC', '#FFD6CB'] as const,
  chat: ['#F7E1F4', '#EFD3F5'] as const,
  games: ['#FFF0D2', '#FFE2B8'] as const,
  status: ['#ECE3FF', '#E2D6FF'] as const,
  widget: ['#3A1D3F', '#8E2A5E', '#FF7A59'] as const,
  invite: ['#FFE7DC', '#FCE0EC'] as const,
};

export const fonts = {
  display: 'Unbounded_700Bold',
  displayMedium: 'Unbounded_600SemiBold',
  regular: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
  extrabold: 'Manrope_800ExtraBold',
} as const;

export const shadow = {
  card: {
    shadowColor: '#D63A62',
    shadowOpacity: 0.1,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 12 },
    elevation: 4,
  },
  button: {
    shadowColor: '#D63A62',
    shadowOpacity: 0.3,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 14 },
    elevation: 6,
  },
} as const;
