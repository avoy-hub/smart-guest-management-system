import emailjs from '@emailjs/browser';

const DEFAULT_EMAILJS_SERVICE_ID = 'service_auuf0mj';
const DEFAULT_EMAILJS_TEMPLATE_ID = 'template_2tx2d62';
const DEFAULT_EMAILJS_PUBLIC_KEY = 'kkERKU3bNn2BcRhS3';

export interface SendVerificationPinParams {
  toEmail: string;
  pinCode: string;
  universityName: string;
}

function getEmailJsConfig() {
  const serviceId =
    (import.meta.env.VITE_EMAILJS_SERVICE_ID as string | undefined)?.trim() ||
    DEFAULT_EMAILJS_SERVICE_ID;
  const templateId =
    (import.meta.env.VITE_EMAILJS_TEMPLATE_ID as string | undefined)?.trim() ||
    DEFAULT_EMAILJS_TEMPLATE_ID;
  const publicKey =
    (import.meta.env.VITE_EMAILJS_PUBLIC_KEY as string | undefined)?.trim() ||
    DEFAULT_EMAILJS_PUBLIC_KEY;

  return { serviceId, templateId, publicKey };
}

function formatEmailJsError(err: unknown): string {
  if (err && typeof err === 'object') {
    const maybe = err as { text?: unknown; message?: unknown; status?: unknown };
    if (typeof maybe.text === 'string' && maybe.text.trim()) {
      return `Failed to send verification email (${maybe.text.trim()}). Please verify your email address and try again.`;
    }
    if (typeof maybe.message === 'string' && maybe.message.trim()) {
      return `Failed to send verification email: ${maybe.message.trim()}`;
    }
  }
  return 'Failed to send the verification PIN email. Please check your connection and try again.';
}

export async function sendVerificationPinEmail({
  toEmail,
  pinCode,
  universityName,
}: SendVerificationPinParams): Promise<{ ok: true } | { ok: false; error: string }> {
  const { serviceId, templateId, publicKey } = getEmailJsConfig();

  try {
    await emailjs.send(
      serviceId,
      templateId,
      {
        to_email: toEmail,
        pin_code: pinCode,
        university_name: universityName,
      },
      {
        publicKey,
      }
    );
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: formatEmailJsError(err),
    };
  }
}
