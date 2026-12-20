const nodemailer= require('nodemailer');
require('dotenv').config();

const transporter= nodemailer.createTransport({
    service:'gmail',
    auth:{user:process.env.EMAIL_USER,pass:process.env.EMAIL_PASS}

});

async function sendVerificationCode (to,code){
    await transporter.sendMail({
        from:`"Full Circle" <${process.env.EMAIL_USER}>`,
        to: to,
        subject: 'Your Full Circle verification code',
        text: `Your verification code is ${code}. It expires in 15 minutes.`,
        html: `<p>Your Full Circle verification code is:</p><h2>${code}</h2><p>It expires in 15 minutes.</p>`
    });
}

module.exports={ sendVerificationCode };