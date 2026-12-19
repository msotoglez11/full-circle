# Full Circle

**Live demo:** https://full-circle-y88o.onrender.com/

Full Circle is an AI-powered soccer training app. It generates tailored practice plans, meal plans, and strength & conditioning plans from the details the user enters. The app sends a detailed, structured prompt to the Google Gemini API and displays the plan it returns. If the user likes a plan, they can save it to MongoDB, and their saved plans load on their dashboard whenever they're logged in.

> The live demo runs on Render's free tier, so the first load after a period of inactivity can take up to a minute.

## Features

- Sign up and log in, with passwords hashed using scrypt and a per-user random salt
- Session-based authentication that protects every plan page
- AI-generated practice, meal, and strength & conditioning plans
- Save plans to a personal dashboard, view them later, and delete them (deleting also removes them from the database)
- Duplicate-email check on sign-up
- Friendly error message when the Gemini API is busy, asking the user to try again later

## Tech stack

- **Backend:** Node.js, Express
- **Views:** EJS templates, CSS
- **Database:** MongoDB Atlas
- **AI:** Google Gemini API (`gemini-2.5-flash`) via the `@google/genai` package
- **Hosting:** Render

## Running locally

1. Clone the repo:
   ```
   git clone https://github.com/msotoglez11/full-circle.git
   cd full-circle
   ```
2. Install dependencies:
   ```
   npm install
   ```
3. Create a `.env` file in the project root:
   ```
   ATLAS_URI=your_mongodb_connection_string
   SESSION_SECRET=your_session_secret
   GEMINI_API_KEY=your_gemini_api_key
   ```
4. Start the server:
   ```
   npm start
   ```
   or `npm run dev` to restart automatically when files change.
5. Open http://localhost:3000

## Database schema

The app uses two MongoDB collections.

**users**

| Field | Type | Description |
|---|---|---|
| name | string | Username |
| email | string | Unique email address |
| password | string | scrypt password hash |
| salt | string | Random salt used for hashing and checking the password |

**plans**

| Field | Type | Description |
|---|---|---|
| userId | string | ID of the user who saved the plan |
| type | string | Plan type: `meal`, `strength`, or `practice` |
| plan | string | Full AI-generated plan text |
| createdAt | Date | When the plan was saved |

## Notes

The app originally targeted Gemini 1.5 and 2.0, but those models were retired, so it now uses `gemini-2.5-flash`. Each prompt asks Gemini for a fixed plain-text structure, because without it the responses came back in inconsistent formats, sometimes as Markdown.
