import { Box, Column, Image, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxHeight, fillMaxSize, fillMaxWidth, paddingAll, size, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';
import { EMPTY_WIDGET, type PartnerWidgetProps } from './types';

/**
 * Виджет «Мы» для Android (Glance через Expo UI): статус партнёра с персонажем,
 * дни вместе и мой статус. Внутри функции нельзя ссылаться на переменные модуля.
 */
const PartnerWidget = (p: PartnerWidgetProps) => {
  'widget';
  const ink = '#3A1D3F';
  const muted = '#7A4E5C';
  return (
    <Box modifiers={[fillMaxSize(), background('#8E2A5E'), cornerRadius(24), paddingAll(10)]}>
      <Row horizontalArrangement={{ spacedBy: 10 }} modifiers={[fillMaxSize()]}>
        <Column verticalArrangement="spaceBetween" modifiers={[width(150), fillMaxHeight(), background('#FFFFFF'), cornerRadius(20), paddingAll(12)]}>
          {p.partnerImage ? <Image source={{ uri: p.partnerImage }} modifiers={[size(56, 56)]} /> : <Spacer modifiers={[size(56, 56)]} />}
          <Column>
            <Text maxLines={2} color={ink} style={{ fontSize: 14, fontWeight: 'bold' }}>{p.partnerStatus}</Text>
            <Text maxLines={1} color={muted} style={{ fontSize: 11 }}>{p.partnerTime ? `${p.partnerName} · ${p.partnerTime}` : p.partnerName}</Text>
          </Column>
        </Column>
        {p.empty ? null : (
          <Column verticalArrangement={{ spacedBy: 10 }} modifiers={[fillMaxWidth(), fillMaxHeight()]}>
            <Column modifiers={[fillMaxWidth(), background('#FFF6F0'), cornerRadius(18), paddingAll(10)]}>
              <Text color={ink} style={{ fontSize: 22, fontWeight: 'bold' }}>{p.days || '—'}</Text>
              <Text color={muted} style={{ fontSize: 11 }}>дней вместе</Text>
            </Column>
            <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: 6 }} modifiers={[fillMaxWidth(), background('#FFF6F0'), cornerRadius(18), paddingAll(8)]}>
              {p.myImage ? <Image source={{ uri: p.myImage }} modifiers={[size(34, 34)]} /> : null}
              <Column>
                <Text color={muted} style={{ fontSize: 11 }}>Мой статус</Text>
                <Text maxLines={2} color={ink} style={{ fontSize: 12, fontWeight: 'bold' }}>{p.myStatus || 'Не выбран'}</Text>
              </Column>
            </Row>
          </Column>
        )}
      </Row>
    </Box>
  );
};

export default createWidget('PartnerWidget', PartnerWidget, EMPTY_WIDGET);
