# SupportMind AI frontend

This React and Vite app is a responsive customer-support chat prototype. Suggested topics and messages are handled in local React state. Replies are simulated; the app is not connected to the FastAPI service or an AI model yet.

## Run

```powershell
npm install
npm run dev
```

Useful scripts:

- `npm run build` creates the production bundle in `dist/`.
- `npm run lint` checks the JavaScript and JSX source.
- `npm run preview` serves the production bundle locally.

## Main source files

- `src/main.jsx` mounts the React application.
- `src/App.jsx` contains the support chat UI and local interaction state.
- `src/App.css` styles the chat interface and responsive layout.
- `src/index.css` defines global page styles.
- `index.html` is Vite's HTML entry point.
