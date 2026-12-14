import { HStack, Image, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { background, containerBackground, font, foregroundStyle, frame, lineLimit, padding, shapes, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import { EMPTY_WIDGET, type PartnerWidgetProps } from './types';

/**
 * Виджет «Мы» для iOS: статус партнёра с персонажем, а в среднем размере ещё
 * счётчик дней вместе и мой статус. Внутри функции нельзя ссылаться на переменные модуля.
 */
const PartnerWidget = (p: PartnerWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const ink = '#3A1D3F';
  const muted = '#7A4E5C';
  const bg = {
    type: 'linearGradient' as const,
    colors: ['#3A1D3F', '#8E2A5E', '#FF7A59'],
    startPoint: { x: 0, y: 0 },
    endPoint: { x: 1, y: 1 },
  };
  const card = (children: React.ReactNode, w?: number) => (
    <VStack alignment="leading" spacing={4} modifiers={[padding({ all: 10 }), frame({ maxWidth: w ?? 10000, maxHeight: 10000, alignment: 'topLeading' }), background('#FFFFFF', shapes.roundedRectangle({ cornerRadius: 20 }))]}>
      {children}
    </VStack>
  );
  const partnerCard = card(
    <>
      <HStack>
        {p.partnerImage ? <Image uiImage={p.partnerImage} modifiers={[frame({ width: 52, height: 52 })]} /> : <Image systemName="heart.fill" color="#D63A62" size={34} />}
        <Spacer />
      </HStack>
      <Spacer />
      <Text modifiers={[font({ size: 14, weight: 'heavy' }), foregroundStyle(ink), lineLimit(2)]}>{p.partnerStatus}</Text>
      <Text modifiers={[font({ size: 11, weight: 'semibold' }), foregroundStyle(muted), lineLimit(1)]}>
        {p.partnerTime ? `${p.partnerName} · ${p.partnerTime}` : p.partnerName}
      </Text>
    </>,
    env.widgetFamily === 'systemMedium' ? 150 : undefined,
  );

  if (env.widgetFamily !== 'systemMedium' || p.empty) {
    return (
      <ZStack modifiers={[containerBackground(bg, 'widget'), widgetURL('vdvoem://status')]}>{partnerCard}</ZStack>
    );
  }
  return (
    <HStack spacing={10} modifiers={[containerBackground(bg, 'widget'), widgetURL('vdvoem://home')]}>
      {partnerCard}
      <VStack spacing={10}>
        {card(
          <>
            <Text modifiers={[font({ size: 22, weight: 'black' }), foregroundStyle(ink)]}>{p.days || '—'}</Text>
            <Text modifiers={[font({ size: 11, weight: 'semibold' }), foregroundStyle(muted)]}>дней вместе</Text>
          </>,
        )}
        {card(
          <HStack spacing={6}>
            {p.myImage ? <Image uiImage={p.myImage} modifiers={[frame({ width: 34, height: 34 })]} /> : null}
            <VStack alignment="leading" spacing={0}>
              <Text modifiers={[font({ size: 11, weight: 'semibold' }), foregroundStyle(muted)]}>Мой статус</Text>
              <Text modifiers={[font({ size: 12, weight: 'heavy' }), foregroundStyle(ink), lineLimit(2)]}>{p.myStatus || 'Не выбран'}</Text>
            </VStack>
          </HStack>,
        )}
      </VStack>
    </HStack>
  );
};

export default createWidget('PartnerWidget', PartnerWidget, EMPTY_WIDGET);
