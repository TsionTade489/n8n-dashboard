# Authentication & Role-Based Access Control Setup

## Overview
The dashboard now supports multi-user authentication with role-based access control:
- **Managers**: Can access Inbox, Telegram, and Analysis dashboards
- **Employees**: Can only access Telegram dashboard

## Setting Up Users

### Option 1: Using Supabase Dashboard (Recommended)

1. Go to your Supabase Dashboard → Authentication → Users
2. Click "Add User" → "Create new user"
3. Enter email and password
4. In the "User Metadata" section, add:
   ```json
   {
     "role": "manager"
   }
   ```
   or
   ```json
   {
     "role": "employee"
   }
   ```

### Option 2: Using Supabase SQL

Create a users table to store roles:

```sql
-- Create users table (optional - roles can also be stored in user_metadata)
CREATE TABLE IF NOT EXISTS users (
  id UUID REFERENCES auth.users(id) PRIMARY KEY,
  email TEXT,
  role TEXT CHECK (role IN ('manager', 'employee')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable Row Level Security
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Create policy to allow users to read their own data
CREATE POLICY "Users can read own data" ON users
  FOR SELECT USING (auth.uid() = id);
```

Then insert users:

```sql
-- After creating a user in Supabase Auth, insert their role
INSERT INTO users (id, email, role)
VALUES (
  'user-uuid-from-auth',
  'manager@company.com',
  'manager'
);
```

### Option 3: Set Role During Sign Up

When creating users programmatically, you can set the role in user_metadata:

```javascript
const { data, error } = await supabase.auth.admin.createUser({
  email: 'employee@company.com',
  password: 'secure-password',
  user_metadata: {
    role: 'employee'
  }
})
```

## Default Behavior

- If no role is found, the user will be treated as an employee (limited access)
- Managers see all tabs: Inbox, Telegram, Analysis
- Employees only see: Telegram
- Unauthenticated users are redirected to `/login`

## Security Notes

1. **Row Level Security (RLS)**: Make sure to enable RLS on your Supabase tables
2. **Role Validation**: The system checks roles on every page load
3. **Protected Routes**: Components are wrapped with `ProtectedRoute` to enforce access control

## Testing

1. Create a manager account with `role: "manager"` in user_metadata
2. Create an employee account with `role: "employee"` in user_metadata
3. Log in as manager - should see all tabs
4. Log in as employee - should only see Telegram tab
5. Try accessing `/` without login - should redirect to `/login`
