import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from '../../components/text';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { MOOD_META } from '@vdvoem/shared';
import { DaysCard } from '../../components/DaysCard';
import { IconChat, IconGame, IconPlay, IconQuestion, IconWidgets } from '../../components/icons';
import { Mood } from '../../components/Mood';
import { Avatar, Button, Screen, Tap, s as ui } from '../../components/ui';
import { usePaired, useStatuses } from '../../lib/queries';
import { useLive } from '../../lib/realtime';
import { useSession } from '../../lib/session';
import { ago, greeting, questionOfDay } from '../../lib/time';
import { useUnread } from '../../lib/unread';
import { colors, fonts, gradients } from '../../theme';

function Tile({
  href,
  grad,
  icon,
  title,
  sub,
  subColor = colors.textMuted,
  badge,
  delay,
}: {
  href: Href;
  grad: readonly [string, string];
  icon: React.ReactNode;
  title: string;
  sub: string;
  subColor?: string;
  badge?: number;
  delay: number;
}) {
  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(600)} style={{ width: '48%', flexGrow: 1 }}>
      <Tap accessibilityRole="button" onPress={() => router.navigate(href)} style={{ borderRadius: 22 }}>
        <LinearGradient colors={grad} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={{ padding: 16, borderRadius: 22, gap: 22 }}>
          {!!badge && (
            <View style={{ position: 'absolute', top: 14, right: 14, minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#FFFFFF', fontFamily: fonts.extrabold, fontSize: 13 }}>{badge > 99 ? '99+' : badge}</Text>
            </View>
          )}
          <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
            {icon}
          </View>
          <View>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ fontFamily: fonts.extrabold, fontSize: 16, color: colors.text }}>
              {title}
            </Text>
            <Text numberOfLines={1} style={{ fontFamily: fonts.semibold, fontSize: 13, color: subColor }}>
              {sub}
            </Text>
          </View>
        </LinearGradient>
      </Tap>
    </Animated.View>
  );
}

export default function Home() {
  const me = useSession((s) => s.me);
  const couple = usePaired();
  const { mine, partner } = useStatuses();
  const online = useLive((s) => s.partnerOnline);
  // На узких экранах кнопка «Ответить» уходит под текст статуса, чтобы ему хватило ширины.
  const compact = useWindowDimensions().width < 380;
  const unread = useUnread();
  const partnerName = couple?.partner?.name ?? 'Партнёр';

  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 16 }} showsVerticalScrollIndicator={false}>
        <Animated.View entering={FadeInDown.duration(600)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.textSecondary }}>{greeting()}</Text>
            <Text numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: 22, color: colors.text }}>{me?.name}</Text>
          </View>
          <View style={{ flexDirection: 'row' }}>
            <Avatar who="me" name={me?.name} />
            <Avatar who="partner" name={partnerName} style={{ marginLeft: -12 }} />
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(600)}>
          <DaysCard startedOn={couple?.startedOn ?? null} />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(160).duration(600)}>
          <Tap
            accessibilityRole="button"
            onPress={() => router.navigate('/chat')}
            style={[ui.card, { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }]}
          >
            <View>
              <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: colors.pink, alignItems: 'center', justifyContent: 'center' }}>
                <Mood mood={partner?.mood ?? 'custom'} size={58} />
              </View>
              <Avatar
                who="partner"
                name={partnerName}
                size={24}
                ring={colors.surface}
                style={{ position: 'absolute', right: -4, bottom: -4, borderColor: online ? colors.online : colors.surface }}
              />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.textSecondary }}>
                {partnerName}
                {partner ? ` · ${ago(partner.updatedAt)}` : ''}
              </Text>
              <Text numberOfLines={compact ? 3 : 2} style={{ fontFamily: fonts.extrabold, fontSize: compact ? 16 : 17, color: colors.text, marginTop: 2 }}>
                {partner ? partner.text || MOOD_META[partner.mood].label : 'Пока без статуса'}
              </Text>
              {compact && <Text style={{ marginTop: 6, fontFamily: fonts.extrabold, fontSize: 13, color: colors.accentDeep }}>Ответить →</Text>}
              </View>
              {!compact && (
                <View style={{ paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.soft }}>
                  <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: colors.accentDeep }}>Ответить</Text>
                </View>
              )}
          </Tap>
        </Animated.View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <Tile href="/watch" grad={gradients.watch} icon={<IconPlay color={colors.accent} />} title="Смотреть" sub="Кино вдвоём" delay={240} />
          <Tile
            href="/chat"
            grad={gradients.chat}
            icon={<IconChat color={colors.accentDeep} />}
            title="Чат"
            sub={unread ? `${unread} ${unread % 10 === 1 && unread % 100 !== 11 ? 'новое' : 'новых'}` : 'Написать'}
            badge={unread}
            delay={240}
          />
          <Tile href="/games" grad={gradients.games} icon={<IconGame color="#C2641C" />} title="Игры" sub="Сыграть вместе" delay={320} />
          <Tile
            href="/status"
            grad={gradients.status}
            icon={<IconWidgets color="#6A44C9" />}
            title="Мой статус"
            sub={mine ? `Сейчас: «${mine.text || MOOD_META[mine.mood].label}»` : 'Поставить'}
            subColor="#4E3A6B"
            delay={320}
          />
        </View>

        <Animated.View entering={FadeInDown.delay(400).duration(600)} style={[ui.card, { padding: 18 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <IconQuestion size={16} color={colors.link} />
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: colors.link, letterSpacing: 0.8, textTransform: 'uppercase' }}>
              Вопрос дня
            </Text>
          </View>
          <Text style={{ marginTop: 8, fontFamily: fonts.extrabold, fontSize: 17, lineHeight: 23, color: colors.text }}>
            {questionOfDay()}
          </Text>
          <Button
            title="Обсудить в чате"
            style={{ marginTop: 14 }}
            onPress={() => router.navigate({ pathname: '/chat', params: { draft: questionOfDay() } })}
          />
        </Animated.View>
      </ScrollView>
    </Screen>
  );
}
