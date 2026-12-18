#!/bin/bash
cd /home/claude/zept
{
echo '<title>ZeptAI Clinical Dashboards</title>'
echo '<meta name="claude:viewport-fit-sides" content="cover">'
echo '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap">'
echo '<style>'; cat style.css; echo '</style>'
cat body.html
echo '<script>'; cat 1-data.js 2-ui.js 3-patient.js 3b-patient-home.js 4-reception.js 4b-reception-hub.js 5-doctor.js 5b-doctor-rx.js 7-admin.js 6-boot.js; echo '</script>'
} > index.html
cat 1-data.js 2-ui.js 3-patient.js 3b-patient-home.js 4-reception.js 4b-reception-hub.js 5-doctor.js 5b-doctor-rx.js 7-admin.js 6-boot.js > /tmp/all.js
node --check /tmp/all.js && echo SYNTAX_OK
wc -c index.html
