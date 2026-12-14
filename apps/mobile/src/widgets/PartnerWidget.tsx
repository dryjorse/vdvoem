import type { PartnerWidgetProps } from './types';

/** В вебе виджетов нет: заглушка с тем же интерфейсом. */
const PartnerWidget = {
  updateSnapshot: (_p: PartnerWidgetProps) => {},
  updateTimeline: (_e: { date: Date; props: PartnerWidgetProps }[]) => {},
  reload: () => {},
};
export default PartnerWidget;
