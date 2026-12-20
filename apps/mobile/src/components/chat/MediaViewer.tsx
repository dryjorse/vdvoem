import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Modal, Pressable, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ChatAttachment } from '@vdvoem/shared';
import { fileUrl } from '../../lib/api';
import { fonts } from '../../theme';
import { IconClose, IconShare } from '../icons';
import { Text } from '../text';

function Video({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = false;
    p.play();
  });
  return <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />;
}

/** Фото или видео на весь экран. */
export function MediaViewer({ a, caption, onClose, onShare }: { a: ChatAttachment | null; caption?: string; onClose: () => void; onShare: (a: ChatAttachment) => void }) {
  const insets = useSafeAreaInsets();
  if (!a) return null;
  const url = fileUrl(a.url);
  const btn = { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center' as const, justifyContent: 'center' as const };
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <Animated.View entering={FadeIn.duration(150)} style={{ flex: 1, backgroundColor: '#120812' }}>
        {a.kind === 'video' ? (
          <Video url={url} />
        ) : (
          <Image source={{ uri: url }} style={{ flex: 1 }} contentFit="contain" accessibilityLabel={caption || 'Фото'} />
        )}
        <View style={{ position: 'absolute', top: insets.top + 8, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={btn}>
            <IconClose size={20} color="#FFFFFF" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Сохранить или переслать" onPress={() => onShare(a)} style={btn}>
            <IconShare size={20} color="#FFFFFF" />
          </Pressable>
        </View>
        {!!caption && (
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 14, paddingBottom: insets.bottom + 16, backgroundColor: 'rgba(18,8,18,0.6)' }}>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 15, color: '#FFFFFF' }}>{caption}</Text>
          </View>
        )}
      </Animated.View>
    </Modal>
  );
}
