# Auth Testing Playbook (Emergent Google OAuth)

This app uses Emergent's Google OAuth. To test auth-gated routes without going
through the real Google flow, seed a session directly in MongoDB.

## Setup test user + session
```
mongosh test_database --eval '
var userId = "test-user-" + Date.now();
var sessionToken = "test_session_" + Date.now();
db.users.insertOne({
  user_id: userId,
  email: "test.user." + Date.now() + "@example.com",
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

## API check
```
curl -s -H "Authorization: Bearer <SESSION_TOKEN>" \
  $REACT_APP_BACKEND_URL/api/auth/me
```

## Browser
Set cookie before visiting protected pages:
```js
await context.add_cookies([{
  name: "session_token",
  value: "<SESSION_TOKEN>",
  domain: "<your-host>",
  path: "/",
  httpOnly: true,
  secure: true,
  sameSite: "None"
}]);
```
