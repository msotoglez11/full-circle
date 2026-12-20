var express = require('express');
var router = express.Router();
const {getCollection}=require('../models/db');
const crypto=require('crypto');
const dns=require('dns').promises;
const { sendVerificationCode }=require('../utils/mailer');
const isLoggedIn=require('../middleware/auth');

const CODE_MINUTES =15;
const MAX_ATTEMPT=5;

const EMAIL_FORMAT=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;


async function checkEmail(email){
  if (!EMAIL_FORMAT.test(email)){
    return 'Please enter a valid email address';
  }
  const domain=email.split('@')[1]
  try{
    const records=await dns.resolveMx(domain);
    if (!records || records.length==0){
      return 'That email domain cannot receive mail';
    }

  } catch(e){
    return 'That email domain does not exist';

  }
  return null;
}

function newCode(){
  return String(crypto.randomInt(0,1000000)).padStart(6,'0');

}

function hashCode(code){
  return crypto.createHash('sha256').update(code).digest('hex');
}

router.get ('/signup', function(req,res){
  console.log('error query:', req.query.error);
  res.render('signup', {error:req.query.error});//in case sign up an existing account, a message will be passed on
});
router.get('/login', function(req,res){
  res.render('login');
});


router.post('/signup/submit', async function(req,res){
  try{
    let conn=getCollection('users');//make sure right connection to the users collection

    const email=String(req.body.email ||'').trim().toLowerCase();
    const emailError=await checkEmail(email);

    if (emailError){
      return res.redirect('/users/signup?error='+encodeURIComponent(emailError));
    }

    let existingUser=await conn.findOne({email:email});
    if (existingUser){
      if (existingUser.verified !== false){
        return res.redirect('/users/signup?error=Email+already+in+use');//add error message to URL
      }
      // Unfinished sign-up (never verified): if a code went out under a minute ago, just go enter it
      if (existingUser.codeSentAt && Date.now() - new Date(existingUser.codeSentAt).getTime() < 60*1000){
        return res.redirect('/users/verify?email='+encodeURIComponent(email)+'&message='+encodeURIComponent('We just sent you a code. Check your email.'));
      }
      // Otherwise start the sign-up over with the new details and a fresh code
      await conn.deleteOne({_id: existingUser._id, verified: false});
    }

    let password=req.body.password;//getting password from body, post
    const salt=crypto.randomBytes(11).toString('hex');
    const keyLength=11;
    let cryptoPassword=crypto.scryptSync(password, salt, keyLength).toString('hex');

    const code=newCode();
    

    let newUser={
      name:String(req.body.name||'').trim(),
      email:email,
      password:cryptoPassword,
      salt:salt,
      verified:false,
      codeHash:hashCode(code),
      codeExpires: new Date(Date.now()+ CODE_MINUTES*60*1000),
      codeAttempts:0,
      codeSentAt: new Date()


    }

    await conn.insertOne(newUser);
    try{
      await sendVerificationCode(email,code);
    } catch(mailError){
      // email failed: remove the unverified account so they can sign up again
      await conn.deleteOne({email: email, verified: false});
      throw mailError;
    }
    res.redirect('/users/verify?email='+encodeURIComponent(email));

  } catch(e){
    console.error(e);
    res.redirect('/users/signup?error='+encodeURIComponent('Something went wrong. Please try again.'));
  }
});

router.post('/login/submit', async function(req,res){
  try{
    let conn=getCollection('users');
    let rawEmail=String(req.body.email || '').trim();
    let email=rawEmail.toLowerCase();
    let password=req.body.password;

    let dbuser=await conn.findOne({email:{$in:[email,rawEmail]}});

    if (!dbuser){
      return res.redirect('/users/login');
    }

    if (dbuser.verified===false){
      return res.redirect('/users/verify?email='+encodeURIComponent(dbuser.email));
    }

    const keyLength=11;
    const salt=dbuser.salt;
    let cryptoPassword=crypto.scryptSync(password, salt, keyLength);

    if (cryptoPassword.toString('hex') === dbuser.password){
      req.session.user=dbuser;
      res.redirect('/plans/practice');

    } else{
      res.redirect('/users/login');

    }

  } catch(e){
    console.error(e);
    res.redirect('/users/login');
  }
} );

router.get('/verify', function(req,res){
  res.render('verify', {email:req.query.email || '', error: req.query.error, message:req.query.message});
});
router.post('/verify/submit', async function(req,res){
  const email=String(req.body.email || '').trim().toLowerCase();
  const back='/users/verify?email='+encodeURIComponent(email);

  try{
    let conn=getCollection('users');
    let user=await conn.findOne({email:email});
    if (!user || user.verified !== false){
      return res.redirect('/users/login');
    }
    if (user.codeAttempts>=MAX_ATTEMPT){
      return res.redirect(back+'&error='+encodeURIComponent('Too many tries. Send a new code.'));
    }
    if (new Date() > user.codeExpires){
      return res.redirect(back+'&error='+encodeURIComponent('That code expired.Send a new code'))

    }

    if (!user.codeHash){
      return res.redirect(back+'&error='+encodeURIComponent('Please send a new code.'));
    }
    const typed=hashCode(String(req.body.code || '').trim());
    const match=crypto.timingSafeEqual(Buffer.from(typed, 'hex'), Buffer.from(user.codeHash,'hex'));

    if (!match){
      await conn.updateOne({_id: user._id}, {$inc:{codeAttempts:1}});
      return res.redirect(back+'&error='+encodeURIComponent('Wrong code. Try again.'));
    }

    await conn.updateOne({_id: user._id},
      {$set:{verified:true}, $unset:{codeHash:'', codeExpires:'', codeAttempts:'', codeSentAt:''}});
    res.redirect('/users/login');


  } catch(e){
    console.error(e)
    res.redirect(back+'&error='+encodeURIComponent('Something went wrong.Please Try again.'));
  }

});

router.post('/verify/resend', async function(req,res){
  const email=String(req.body.email || '').trim().toLowerCase();
  const back='/users/verify?email='+encodeURIComponent(email);

  try{
    let conn=getCollection('users');
    let user=await conn.findOne({email:email});
    if (!user || user.verified !== false){
      return res.redirect('/users/login');
    }
    if(user.codeSentAt && Date.now() - new Date(user.codeSentAt).getTime()< 60*1000){
      return res.redirect(back+'&error='+encodeURIComponent('Wait a minute before asking for a new code.'));

    }
    const code=newCode();
    await conn.updateOne({_id:user._id}, {$set: {
      codeHash:hashCode(code),
      codeExpires: new Date(Date.now() + CODE_MINUTES*60*1000),
      codeAttempts:0,
      codeSentAt:new Date()
    }});
    await sendVerificationCode(email,code);
    res.redirect(back+'&message='+encodeURIComponent('New code sent.'));

  } catch(e){
    console.error(e)
    res.redirect(back+'&error='+encodeURIComponent('Could not send the email. Try again.' ));

  }
});

// ---------- Profile ----------

// Hashes a password the same way sign-up and login do
function hashPassword(password, salt){
  const keyLength=11;
  return crypto.scryptSync(password, salt, keyLength).toString('hex');
}

// True if the typed password matches the user's saved one
function passwordMatches(user, typed){
  const a=Buffer.from(hashPassword(String(typed || ''), user.salt), 'hex');
  const b=Buffer.from(user.password, 'hex');
  return a.length===b.length && crypto.timingSafeEqual(a, b);
}

// Fresh copy of the logged-in user from the database
async function currentUser(req){
  const { ObjectId }=require('mongodb');
  return getCollection('users').findOne({_id: new ObjectId(String(req.session.user._id))});
}

router.get('/profile', isLoggedIn, async function(req,res){
  const user=await currentUser(req);
  if (!user){
    req.session.destroy();
    return res.redirect('/users/login');
  }
  const plans=getCollection('plans');
  const planCount=await plans.countDocuments({userId: {$in: [String(user._id), user._id]}});
  res.render('profile', {profile: user, planCount: planCount, error: req.query.error, message: req.query.message});
});

router.post('/profile/password', isLoggedIn, async function(req,res){
  try{
    const user=await currentUser(req);
    const current=req.body.currentPassword;
    const next=String(req.body.newPassword || '');
    const confirm=String(req.body.confirmPassword || '');

    if (!user || !passwordMatches(user, current)){
      return res.redirect('/users/profile?error='+encodeURIComponent('Your current password is incorrect.'));
    }
    if (next.length < 8){
      return res.redirect('/users/profile?error='+encodeURIComponent('New password must be at least 8 characters.'));
    }
    if (next !== confirm){
      return res.redirect('/users/profile?error='+encodeURIComponent('New passwords do not match.'));
    }

    const salt=crypto.randomBytes(11).toString('hex');//new salt with every password change
    await getCollection('users').updateOne({_id: user._id}, {$set: {password: hashPassword(next, salt), salt: salt}});
    res.redirect('/users/profile?message='+encodeURIComponent('Password updated.'));
  } catch(e){
    console.error(e);
    res.redirect('/users/profile?error='+encodeURIComponent('Something went wrong. Try again.'));
  }
});

router.post('/profile/delete', isLoggedIn, async function(req,res){
  try{
    const user=await currentUser(req);
    if (!user || !passwordMatches(user, req.body.password)){
      return res.redirect('/users/profile?error='+encodeURIComponent('Password is incorrect. Account not deleted.'));
    }
    // delete every saved plan first, then the account itself
    await getCollection('plans').deleteMany({userId: {$in: [String(user._id), user._id]}});
    await getCollection('users').deleteOne({_id: user._id});
    req.session.destroy(function(){
      res.redirect('/users/signup?error='+encodeURIComponent('Your account and saved plans were deleted.'));
    });
  } catch(e){
    console.error(e);
    res.redirect('/users/profile?error='+encodeURIComponent('Something went wrong. Try again.'));
  }
});

router.get('/logout', function(req,res){
  req.session.destroy();
  res.redirect('/users/login');
})




module.exports = router;
