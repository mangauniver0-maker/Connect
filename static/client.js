// Client Supabase partagé par les scripts de chaque page.
const supabaseSdk = window.supabase;
if (!supabaseSdk || typeof supabaseSdk.createClient !== "function") {
  console.error("Le SDK Supabase n'a pas pu être chargé.");
} else {
  window.connectClient = supabaseSdk.createClient(
    document.body.dataset.url,
    document.body.dataset.key
  );
}
