# Test Credentials — AI Workforce

## Authentication
This app uses **Emergent Google OAuth** — no app-managed passwords.
For automated testing, seed a session directly in MongoDB.

### Seed a test operator session
```bash
mongosh test_database --eval '
var ts = Date.now();
var userId = "test-user-" + ts;
var sessionToken = "test_session_" + ts;
db.users.insertOne({
  user_id: userId,
  email: "test.operator." + ts + "@example.com",
  name: "Test Operator",
  picture: "https://via.placeholder.com/150",
  created_at: new Date().toISOString()
});
db.user_sessions.insertOne({
  user_id: userId,
  session_token: sessionToken,
  expires_at: new Date(Date.now() + 7*24*60*60*1000).toISOString(),
  created_at: new Date().toISOString()
});
print("USER_ID=" + userId);
print("SESSION_TOKEN=" + sessionToken);
'
```

### Backend API test
```
curl -H "Authorization: Bearer <SESSION_TOKEN>" \
  https://smart-work-learn.preview.emergentagent.com/api/auth/me
```

### Browser test (Playwright)
Set `session_token` cookie before navigating to protected pages
(httpOnly, secure, sameSite=None, domain=app host, path=/).

## Public routes (no auth)
- `/login`
- `/portal`
- `/portal/job/:jobId`
- `/portal/success`
- `POST /api/portal/jobs`
- `GET /api/feed/remotive`
- `GET /api/agents`
