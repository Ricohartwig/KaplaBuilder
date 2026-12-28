import { t } from '@/lib/i18n';

const TEXTS: Record<string, string> = {
  invalid_credentials: 'E-Mail oder Passwort stimmt nicht.',
  email_not_confirmed: 'Bestätige zuerst deine Adresse über den Link in der E-Mail.',
  user_already_exists: 'Zu dieser Adresse gibt es schon ein Konto. Melde dich an.',
  email_exists: 'Zu dieser Adresse gibt es schon ein Konto. Melde dich an.',
  weak_password: 'Dieses Passwort ist zu leicht zu erraten. Nimm ein längeres.',
  same_password: 'Das ist schon dein Passwort. Wähle ein neues.',
  email_address_invalid: 'Diese E-Mail-Adresse funktioniert nicht.',
  validation_failed: 'Diese E-Mail-Adresse funktioniert nicht.',
  over_email_send_rate_limit: 'Es wurden gerade zu viele E-Mails verschickt. Versuche es später noch einmal.',
  over_request_rate_limit: 'Zu viele Versuche. Warte ein paar Minuten.',
  email_address_not_authorized: 'An diese Adresse können wir gerade keine E-Mail schicken.',
  otp_expired: 'Der Link ist abgelaufen oder wurde schon benutzt. Fordere einen neuen an.',
  access_denied: 'Die Anmeldung wurde abgebrochen.',
  signup_disabled: 'Neue Konten sind gerade nicht möglich.',
};

export function authErrorText(error: unknown): string {
  const { code, name } = (typeof error === 'object' && error !== null ? error : {}) as { code?: string; name?: string };
  if (code && TEXTS[code]) return t(TEXTS[code]);
  if (name === 'AuthRetryableFetchError' || error instanceof TypeError) return t('Keine Verbindung. Prüfe dein Internet und versuche es noch einmal.');
  return t('Das hat nicht geklappt. Versuche es noch einmal.');
}
