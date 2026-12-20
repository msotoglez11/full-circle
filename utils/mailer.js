
require('dotenv').config();

async function sendVerificationCode(to,code){
    const controller=new AbortController();
    const timer=setTimeout(()=> controller.abort(),10000);

    try{
        const response=await fetch('https://api.brevo.com/v3/smtp/email', {
            method:'POST',
            headers:{
                'api-key':process.env.BREVO_API_KEY,
                'Content-Type':'application/json',
                'Accept':'application/json'
            },
            body:JSON.stringify({
                sender:{name: 'Full Circle', email: process.env.EMAIL_USER},
                to: [{email:to}],
                subject: 'Your Full Circle verification code',
                textContent:`Your verification code is ${code}. It expires in 15 minutes.`,
                htmlContent:`<p>Your Full Circle verification is :</p><h2>${code}</h2><p>. It expires in 15 minutes.</p>`
            }),
            signal:controller.signal

        });
        if (!response.ok){
        const details=await response.text();
        throw new Error('Brevo send has failed: '+ response.status +' '+ details);


        }

    } finally{
        clearTimeout(timer);
    }
    
}

module.exports={ sendVerificationCode };