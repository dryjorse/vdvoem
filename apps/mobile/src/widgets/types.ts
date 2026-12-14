/** Данные виджета «Мы». Картинки — file:// пути к PNG персонажей в общей папке виджетов. */
export type PartnerWidgetProps = {
  partnerName: string;
  partnerStatus: string;
  partnerImage: string;
  /** «в 14:05» — когда партнёр обновил статус. */
  partnerTime: string;
  days: string;
  myStatus: string;
  myImage: string;
  /** Пара ещё не связана или пользователь не вошёл. */
  empty: boolean;
};

export const EMPTY_WIDGET: PartnerWidgetProps = {
  partnerName: 'Вдвоём',
  partnerStatus: 'Откройте приложение, чтобы связаться с партнёром',
  partnerImage: '',
  partnerTime: '',
  days: '',
  myStatus: '',
  myImage: '',
  empty: true,
};
