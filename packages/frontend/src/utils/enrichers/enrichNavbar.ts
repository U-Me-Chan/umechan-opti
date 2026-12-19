import { EpdsBoard, LinkItem, UnmodFlag } from "@umechan/shared";

export const enrichNavbar = (boards: EpdsBoard[], unmod: UnmodFlag) => {
  const boardsItems: LinkItem[] = boards.map((board) => ({
    title: board.name,
    url: unmod === 'true' ? `/board/${board.tag}?unmod=true` : `/board/${board.tag}`,
  }));

  const navItems: LinkItem[] = [
    { title: 'Главная', url: unmod === 'true' ? '/feed?unmod=true' : '/feed' },
    { title: 'Chat UI', url: unmod === 'true' ? '/chat?unmod=true' : '/chat' },
  ];

  const chansItems: LinkItem[] = [
    { title: 'Шизач', url: 'https://scheoble.xyz/', target: '_blank' },
    { title: 'Писсичан', url: 'https://pissychan.oxore.net/', target: '_blank' },
    { title: 'Оно в стазисе', url: 'https://web.archive.org/web/20231209212928/http://u05917ya.bget.ru/', target: '_blank' },
  ];

  const otherItems: LinkItem[] = [
    { title: 'Дискорд', url: 'https://discord.gg/DhhjsVgXBG', target: '_blank' },
    { title: 'Исходники', url: 'https://github.com/U-Me-Chan', target: '_blank' },
  ];

  return {
    'Навигация': navItems,
    'Доски': boardsItems,
    'Наши чаны': chansItems,
    'Другие ссылки': otherItems,
  };
}
