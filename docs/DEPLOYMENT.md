# النشر على مشروع الفندق

1. أنشئ مشروع Supabase مجانيًا مخصصًا باسم retac-hr داخل مؤسسة مؤهلة. تحقق من اسم المشروع ومرجعه في لوحة Supabase قبل تطبيق الترحيلات. يلزم PostgreSQL 15 أو أحدث مع Auth وStorage وpg_cron.
2. من مجلد المستودع نفذ أوامر الربط التالية باستخدام جلسة CLI مصرّح بها. راجع قائمة الترحيلات قبل الدفع.
3. امنع التسجيل العام في إعدادات Auth للمشروع المستضاف. اضبط Site URL على رابط النشر الموثق، واسمح بعنوان إعادة التوجيه الخاص بالتطبيق. اضبط وسيلة إرسال الدعوات المعتمدة للفندق وتحقق من وصول رسالة اختبار. حفظ الإعداد في config.toml وحده لا يحدّث إعدادات المشروع المستضاف.
4. في Vercel استورد مستودع retac-hr في حساب الفندق المصرح له. اختر Vite ومجلد الجذر الحالي وNode.js 24. أمر البناء npm run build والمخرجات dist. استخدام الفندق تجاري، ويحتاج إلى خطة تسمح بهذا الاستخدام. تحقق من أهلية الفريق الحالي قبل النشر.
5. اضبط VITE_SUPABASE_URL وVITE_SUPABASE_PUBLISHABLE_KEY في إعدادات Vercel وأعد البناء. يستخدم التطبيق مفتاح النشر العام فقط. تدير Supabase أسرار دالة دعوات المستخدمين على الخادم.
6. راجع تقارير الأمان في Supabase، ونتائج cron.job_run_details. تحقق من تسجيل الدخول والدعوات والمرفقات والإلغاء والموافقة بحسابين منفصلين. وثّق رابط النشر ونتيجة الاختبار قبل بدء التشغيل.

```sh
npx supabase login
npx supabase link --project-ref "$RETAC_PROJECT_REF"
npx supabase migration list
npx supabase db push
npx supabase functions deploy invite-user
```

## إنشاء أول مسؤول

بعد تطبيق الترحيلات، أنشئ مستخدمًا من **Supabase → Authentication → Users** وتأكد من هويته وبريده. انسخ UUID الحساب. شغّل الاستعلام التالي في SQL Editor للمشروع المخصص بعد استبدال القيمة بين علامتي الاقتباس.

```sql
update public.user_profiles
set role = 'ADMIN', enabled = true
where id = 'REPLACE_WITH_VERIFIED_AUTH_USER_UUID'::uuid
returning id, email, role, enabled;
```

تحقق من ظهور صف واحد يطابق حساب المسؤول ثم سجّل الدخول. إذا أُنشئ الحساب قبل تطبيق الترحيلات، أنشئ صفه أولًا من auth.users داخل المحرر الإداري.

```sql
insert into public.user_profiles (id, email)
select id, email from auth.users
where id = 'REPLACE_WITH_VERIFIED_AUTH_USER_UUID'::uuid
on conflict (id) do nothing;
```

يمكن للمسؤول دعوة بقية المستخدمين من **الإعدادات ← الحسابات**، ثم ربط كل حساب بملف الموظف. نفّذ الاختبارات على سجلات مخصصة للاختبار قبل استيراد بيانات الموظفين.
