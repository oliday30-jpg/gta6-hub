// Configuration du site.
//
// Tant que supabaseUrl est vide, le site fonctionne en "mode local" :
// profils et vidéos sont gardés dans le navigateur de l'appareil (pratique pour tester).
//
// Une fois Supabase créé (voir README.md, étape 2), collez ici les deux valeurs de
// Supabase > Project Settings > API. La clé "anon" est faite pour être publique :
// ce sont les règles de sécurité (supabase/schema.sql) qui protègent les données.
export const CONFIG = {
  supabaseUrl: "https://vqrachspjdglrjmnkpsn.supabase.co",
  supabaseAnonKey: "sb_publishable_JVx-Qxzz43SscjgAs7by7g_xZQTvdXO",
};
