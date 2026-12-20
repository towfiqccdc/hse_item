/* =====================================================================
   CONFIG  – only these two lines change if you move to another project
   ===================================================================== */
const SUPABASE_URL = 'https://kokfovdjkxhjmtjxinqc.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtva2ZvdmRqa3hoam10anhpbnFjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NDA1MzIsImV4cCI6MjExMjAxNjUzMn0.L8IXVafUujPDammt8FEls2ZVZxqrE93bg85PkzLFuYs';
const BUCKET = 'hse-photos';
const DUE_SOON_DAYS = 30; // must match the inventory_view definition in the database

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const photoUrl = p => p ? `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${p}` : '';

