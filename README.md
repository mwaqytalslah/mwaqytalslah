# خدمة رسم الإمساكية المطابقة للمعاينة

هذه الخدمة تشغّل `index.html` في Chromium headless وتستدعي `draw()` نفسها التي تستخدمها المعاينة. لذلك لا تستخدم مولد Google Slides المبسط.

## التشغيل المحلي

```bash
npm install
npx playwright install chromium
RENDER_SERVICE_TOKEN=ضع_توكنًا_قويًا npm start
```

اختبار الصحة:

```bash
curl http://localhost:8080/healthz
```

## النشر على Cloud Run

بعد تفعيل Cloud Run وArtifact Registry في مشروع Google Cloud:

```bash
gcloud builds submit --tag REGION-docker.pkg.dev/PROJECT_ID/imsakiyah/renderer .
gcloud run deploy imsakiyah-renderer \
  --image REGION-docker.pkg.dev/PROJECT_ID/imsakiyah/renderer \
  --region REGION --memory 1Gi --cpu 1 --timeout 120 \
  --set-env-vars RENDER_SERVICE_TOKEN=توكن_قوي
```

يمكن جعل الخدمة عامة مع بقاء الحماية من خلال `RENDER_SERVICE_TOKEN`، أو إبقاؤها خاصة وربطها بهوية خدمة تسمح لـ Apps Script بالوصول حسب إعداد Google Cloud.

## ربط Apps Script

ضع خاصيتي Script Properties التاليتين:

- `IMSAKIYAH_RENDER_SERVICE_URL`: رابط Cloud Run بدون `/render`.
- `IMSAKIYAH_RENDER_SERVICE_TOKEN`: نفس قيمة `RENDER_SERVICE_TOKEN`.

أصبح `generateTelegramDailyImage_()` يستدعي `/render`، ويحفظ PNG الناتج في Drive ويضعه داخل Google Slides قبل إرساله إلى Telegram. إذا لم يتم ضبط الرابط، يفشل المسار بوضوح ولا يرسل صورة مبسطة مختلفة.

## عقد الطلب

يرسل Apps Script التصميم، التخطيط المحفوظ، الحقول، صف اليوم، النصوص، وحالة الظهور. حجم Canvas الأساسي 761×1344، وتلتقط الخدمة PNG بدقة device scale factor يساوي 2، أي 1522×2688.

لا ترسل Bot Token إلى هذه الخدمة؛ التوكن يبقى داخل Apps Script ويُستخدم فقط عند الإرسال إلى Telegram.
