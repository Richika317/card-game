/* オンライン対戦の通信先（Firebase Realtime Database）。
   いまは「ローグ・アセント オンライン」と同じFirebaseプロジェクトを借りている（live/cg_<部屋番号>/ だけを使う）。
   専用のプロジェクトを作ったら、ここを差し替える。null にするとオンライン対戦は同じ端末の別タブ同士だけになる。 */
window.FB_CONFIG={
  apiKey:"AIzaSyByZ_tkTUy6SrugJJYXyv7xGhAQIz2gmVQ",
  authDomain:"rogue-ascent-online.firebaseapp.com",
  databaseURL:"https://rogue-ascent-online-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId:"rogue-ascent-online",
  storageBucket:"rogue-ascent-online.firebasestorage.app",
  messagingSenderId:"592911950718",
  appId:"1:592911950718:web:f2995a5a56f856f617092f"
};
