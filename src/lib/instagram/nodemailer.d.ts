declare module "nodemailer" {
  type Attachment = { filename: string; content: Buffer; cid: string; contentType: string; contentDisposition: "inline" };
  type Message = { from: string; to: string; subject: string; text: string; html: string; attachments: Attachment[]; headers?: Record<string, string> };
  export function createTransport(options: {
    host: string; port: number; secure: boolean; auth: { user: string; pass: string };
    connectionTimeout?: number; greetingTimeout?: number; socketTimeout?: number; tls?: { ca?: string };
  }): { sendMail(message: Message): Promise<{ messageId: string; accepted: string[] }>; close(): void };
}
