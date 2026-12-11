# React app - Al Ahmari Produce Store
React + Vite storefront in a separate directory; the legacy root website is preserved.

Build variables: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (publishable/anon key only; never use service_role).

The app reads active products and staff shifts, then inserts orders and order_items. Admin/staff point management remains disabled pending secure authentication and RLS policies.