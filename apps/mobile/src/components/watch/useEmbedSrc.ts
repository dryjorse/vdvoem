import { useMemo } from 'react';
import { expectedPosition, type WatchSessionDto } from '@vdvoem/shared';
import { useClock } from '../../lib/watchBus';
import { embedUrl } from './embedUrl';

/** Адрес встраивания, посчитанный один раз на сеанс: иначе страница перезагружалась бы. */
export function useEmbedSrc(session: WatchSessionDto) {
  return useMemo(
    () => embedUrl(session, expectedPosition(session, Date.now(), useClock.getState().offset)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session.id],
  );
}
