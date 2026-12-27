import { createTransport } from "nodemailer";

async function check() {
  const url = new URL(process.env.SMTP_URL || "");
  if (
    url.protocol !== "smtps:" ||
    url.port !== "465" ||
    url.hostname !== "email-smtp.ap-southeast-1.amazonaws.com" ||
    !url.username ||
    !url.password ||
    !process.env.MAIL_FROM
  )
    throw Error();
  await createTransport(url.href).verify();
  console.log("SES SMTP TLS and authentication verified");
}
check().catch(() => {
  console.error("SES configuration or authentication failed");
  process.exitCode = 1;
});
