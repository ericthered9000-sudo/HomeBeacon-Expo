#!/bin/bash
# Upload HomeBeacon to Play Console closed testing
set -e

echo "========================================"
echo "HomeBeacon Upload to Closed Testing"
echo "========================================"
echo "Package: com.keystonedigital.homebeacon"
echo ""

# Verify AAB exists
if [ ! -f "android/app/build/outputs/bundle/release/app-release.aab" ]; then
    echo "ERROR: AAB not found!"
    echo "Expected: android/app/build/outputs/bundle/release/app-release.aab"
    exit 1
fi

# Check AAB signature
echo "=== AAB Signature ==="
unzip -p android/app/build/outputs/bundle/release/app-release.aab META-INF/ANDROIDD.RSA 2>/dev/null | keytool -printcert 2>/dev/null | grep SHA1 | head -1

echo ""
echo "=== Starting Fastlane Upload ==="
echo "This will upload to CLOSED TESTING track"
echo ""

# Run Fastlane
fastlane android upload_closed

echo ""
echo "========================================"
if [ $? -eq 0 ]; then
    echo "Upload successful!"
    echo ""
    echo "Next steps:"
    echo "1. Go to Play Console → Testing → Closed testing"
    echo "2. Review and release the track"
    echo "3. Add tester emails"
else
    echo "Upload failed. Check error above."
fi
echo "========================================"
