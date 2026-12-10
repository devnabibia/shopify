import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  auth: { user: process.env.EMAIL, pass: process.env.PASSWORD },
});

export const sendMail = async ({ recipient, subject, mail }) => {
  if (!process.env.EMAIL || !process.env.PASSWORD) {
    throw new Error("Email delivery is not configured.");
  }
  return transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.EMAIL,
    to: recipient,
    subject,
    html: mail,
  });
};
