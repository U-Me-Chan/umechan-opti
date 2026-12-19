// Intl formatters are expensive to construct; a 500-reply thread formats
// hundreds of timestamps per SSR, so the formatters are built once per module.
const dateFormatter = new Intl.DateTimeFormat("ru-RU");
const timeFormatter = new Intl.DateTimeFormat("ru-RU", { timeStyle: "short" });
const chatDateFormatter = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit" });

export const formatDateTime = (timestamp: number) => {
  const normalized = new Date(timestamp * 1000); // TODO: тут может быть нужен TZ конвертинг
  const date = dateFormatter.format(normalized);
  const time = timeFormatter.format(normalized);
  return `${date} ${time}`;
};

function isToday(date: Date) {
  const today = new Date();

  return date.getFullYear() === today.getFullYear() &&
         date.getMonth() === today.getMonth() &&
         date.getDate() === today.getDate();
}

export const formatChatDateTime = (timestamp: number) => {
  const normalized = new Date(timestamp * 1000); // TODO: тут может быть нужен TZ конвертинг
  const date = chatDateFormatter.format(normalized);
  const time = timeFormatter.format(normalized);
  return isToday(normalized) ? `${time}` : `${time} ${date}`;
};