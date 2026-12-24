const admin = require('firebase-admin');

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

async function checkAndSendReminders() {
  const now = new Date();

  const schedulesSnap = await db.collection('jadwal_2026')
    .where('isCompleted', '==', false)
    .get();

  const tokensSnap = await db.collection('fcm_tokens').get();
  const tokens = [];
  tokensSnap.forEach(doc => {
    const tokenVal = doc.data().token || doc.id;
    if (tokenVal && tokenVal.length > 20) {
      tokens.push(tokenVal);
    }
  });

  if (tokens.length === 0) {
    console.log("Tidak ada token terdaftar.");
    return;
  }

  for (const docSnap of schedulesSnap.docs) {
    const item = docSnap.data();
    if (!item.date || !item.exactTime) continue;

    const eventDate = new Date(`${item.date}T${item.exactTime}:00+07:00`);
    if (isNaN(eventDate.getTime())) continue;
    const diffInMinutes = Math.floor((eventDate.getTime() - now.getTime()) / (1000 * 60));

    let title = "";
    let body = "";
    let notificationTag = "";
    let updateFlag = null;

    if (diffInMinutes >= 110 && diffInMinutes <= 130 && !item.sentH2) {
      title = "Pengingat Jadwal Meudike (H-2 Jam)";
      body = `Perhatian: Acara dzikir di ${item.place} akan dimulai 2 jam lagi pukul ${item.exactTime} WIB. Mohon bersiap-siap.`;
      notificationTag = `h2-${docSnap.id}`;
      updateFlag = { sentH2: true };
    } else if (diffInMinutes >= 50 && diffInMinutes <= 70 && !item.sentH1) {
      title = "Pengingat Jadwal Meudike (H-1 Jam)";
      body = `Pengingat Terakhir: Acara dzikir di ${item.place} akan dimulai 1 jam lagi pukul ${item.exactTime} WIB.`;
      notificationTag = `h1-${docSnap.id}`;
      updateFlag = { sentH1: true };
    }

    if (title && body) {
      const message = {
        notification: {
          title: title,
          body: body
        },
        data: {
          tag: notificationTag,
          scheduleId: docSnap.id
        },
        tokens: tokens
      };

      try {
        const response = await admin.messaging().sendEachForMulticast(message);
        console.log(`Sukses mengirim notifikasi untuk ${item.place}:`, response.successCount);
        if (updateFlag) {
          await docSnap.ref.update(updateFlag);
        }
      } catch (err) {
        console.error(`Gagal mengirim notifikasi untuk ${item.place}:`, err);
      }
    }
  }
}

checkAndSendReminders().catch(console.error);
