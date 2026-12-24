// The numbers that belong to an account. These are Google's public test numbers: they show test
// adverts and never earn anything. Swap them for the real ones before release, together with
// `admob_app_id` in android/app/src/main/res/values/strings.xml (docs/release.md).
export const ACCOUNTS = {
  /** AdMob → Apps → Drew → Ad units → rewarded */
  rewarded: 'ca-app-pub-3940256099942544/5224354917',
  test: true,
};
