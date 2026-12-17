export type HyloLocale = 'en' | 'kn';
export type HyloMood = 'friendly' | 'playful' | 'excited' | 'reassuring' | 'professional';
export type HyloMessageKind = 'loading' | 'success' | 'error' | 'warning' | 'empty';
export type HyloOperation =
  | 'app'
  | 'home'
  | 'listing'
  | 'search'
  | 'product'
  | 'cart'
  | 'checkout'
  | 'order'
  | 'auth'
  | 'google'
  | 'session'
  | 'wishlist'
  | 'signout'
  | 'general';

type BilingualMessages = Record<HyloLocale, readonly string[]>;

const messages: Record<HyloOperation, Record<HyloMessageKind, BilingualMessages>> = {
  app: {
    loading: { en: ['Getting everything ready for you...', 'Making your shopping space feel just right...', 'One moment, we’re setting things up!'], kn: ['ನಿಮಗಾಗಿ ಎಲ್ಲವನ್ನೂ ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ...', 'ನಿಮ್ಮ ಶಾಪಿಂಗ್ ಸ್ಥಳವನ್ನು ಸಿದ್ಧಗೊಳಿಸುತ್ತಿದ್ದೇವೆ...', 'ಒಂದು ಕ್ಷಣ, ನಾವು ಎಲ್ಲವನ್ನೂ ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ!'] },
    success: { en: ['You’re all set!'], kn: ['ನೀವು ಸಿದ್ಧರಾಗಿದ್ದೀರಿ!'] },
    error: { en: ['Oops! Something didn’t start as planned. Please try again.'], kn: ['ಓಹ್! ಏನೋ ಅಡ್ಡಿಯಾಗಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['This may take a little longer than usual.'], kn: ['ಇದಕ್ಕೆ ಸಾಮಾನ್ಯಕ್ಕಿಂತ ಸ್ವಲ್ಪ ಹೆಚ್ಚು ಸಮಯ ಬೇಕಾಗಬಹುದು.'] },
    empty: { en: ['Nothing here yet.'], kn: ['ಇಲ್ಲಿ ಇನ್ನೂ ಏನೂ ಇಲ್ಲ.'] },
  },
  home: {
    loading: { en: ['Setting up your shopping space...', 'Finding the good finds nearby...', 'Making room for something lovely!'], kn: ['ನಿಮ್ಮ ಶಾಪಿಂಗ್ ಸ್ಥಳವನ್ನು ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ...', 'ಹತ್ತಿರದ ಉತ್ತಮ ಉತ್ಪನ್ನಗಳನ್ನು ಹುಡುಕುತ್ತಿದ್ದೇವೆ...', 'ಪ್ರಿಯ ಉತ್ಪನ್ನಗಳಿಗೆ ಸ್ಥಳ ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ!'] },
    success: { en: ['Welcome back. Let’s find something lovely!'], kn: ['ಮತ್ತೆ ಸ್ವಾಗತ. ಯಾವುದಾದರೂ ಉತ್ತಮವಾದದ್ದನ್ನು ಹುಡುದೋಣ!'] },
    error: { en: ['We couldn’t set up the market. Please try again.'], kn: ['ಮಾರುಕಟ್ಟೆಯನ್ನು ಸಿದ್ಧಪಡಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['Some recommendations may take a moment.'], kn: ['ಕೆಲವು ಶಿಫಾರಸುಗಳಿಗೆ ಸ್ವಲ್ಪ ಸಮಯ ಬೇಕಾಗಬಹುದು.'] },
    empty: { en: ['No local finds here just yet.'], kn: ['ಇಲ್ಲಿ ಇನ್ನೂ ಸ್ಥಳೀಯ ಉತ್ಪನ್ನಗಳಿಲ್ಲ.'] },
  },
  listing: {
    loading: { en: ['Finding the perfect picks...', 'Gathering the good stuff for you...', 'Almost there. Great finds await!'], kn: ['ಸರಿಯಾದ ಉತ್ಪನ್ನಗಳನ್ನು ಹುಡುಕುತ್ತಿದ್ದೇವೆ...', 'ನಿಮಗಾಗಿ ಉತ್ತಮ ಉತ್ಪನ್ನಗಳನ್ನು ಸಂಗ್ರಹಿಸುತ್ತಿದ್ದೇವೆ...', 'ಇದ್ದೇ ಇದೆ. ಉತ್ತಮ ಉತ್ಪನ್ನಗಳು ಕಾಯುತ್ತಿವೆ!'] },
    success: { en: ['Here are the picks we found!'], kn: ['ನಾವು ಕಂಡುಕೊಂಡ ಆಯ್ಕೆಗಳು ಇಲ್ಲಿವೆ!'] },
    error: { en: ['We couldn’t bring in these products. Please try again.'], kn: ['ಈ ಉತ್ಪನ್ನಗಳನ್ನು ತೋರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['Stock and availability may change quickly.'], kn: ['ಸ್ಟಾಕ್ ಮತ್ತು ಲಭ್ಯತೆಯು ಬೇಗ ಬದಲಾಗಬಹುದು.'] },
    empty: { en: ['No products match yet. Try another filter!'], kn: ['ಇನ್ನು ಯಾವುದೇ ಉತ್ಪನ್ನಗಳು ಹೊಂದಿಕೆಯಾಗಿಲ್ಲ. ಬೇರೆ ಫಿಲ್ಟರ್ ಪ್ರಯತ್ನಿಸಿ!'] },
  },
  search: {
    loading: { en: ['Looking for something special?', 'Searching the shelves for you...', 'A good find could be one moment away!'], kn: ['ವಿಶೇಷ ಏನನ್ನಾದರೂ ಹುಡುಕುತ್ತಿದ್ದೀರಾ?', 'ನಿಮಗಾಗಿ ಅಂಗಡಿಯ ಶೆಲ್ವ್ಗಳನ್ನು ಹುಡುಕುತ್ತಿದ್ದೇವೆ...', 'ಒಂದು ಕ್ಷಣದಲ್ಲಿ ಉತ್ತಮ ಉತ್ಪನ್ನ ದೊರೆಯಬಹುದು!'] },
    success: { en: ['We found a few possibilities!'], kn: ['ಕೆಲವು ಸಾಧ್ಯತೆಗಳು ಕಂಡುಕೊಂಡಿವೆ!'] },
    error: { en: ['Search took a little detour. Please try again.'], kn: ['ಹುಡುಕಾಟದಲ್ಲಿ ಒಂದು ತೊಂದರೆ ಆಯಿತು. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['Try a shorter or different search.'], kn: ['ಸ್ವಲ್ಪ ಸಂಕ್ಷಿಪ್ತ ಅಥವಾ ಬೇರೆ ಪದವನ್ನು ಪ್ರಯತ್ನಿಸಿ.'] },
    empty: { en: ['We couldn’t find that one. Try another search!'], kn: ['ಅದನ್ನು ಹುಡುಕಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಬೇರೆ ಹುಡುಕಾಟ ಪ್ರಯತ್ನಿಸಿ!'] },
  },
  product: {
    loading: { en: ['Getting all the details ready...', 'Bringing the product story to life...', 'One moment. We’re checking the little details!'], kn: ['ಉತ್ಪನ್ನದ ಎಲ್ಲಾ ವಿವರಗಳನ್ನು ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ...', 'ಉತ್ಪನ್ನದ ಸಂಪೂರ್ಣ ವಿವರಗಳನ್ನು ತರುತ್ತಿದ್ದೇವೆ...', 'ಒಂದು ಕ್ಷಣ. ಸಣ್ಣ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸುತ್ತಿದ್ದೇವೆ!'] },
    success: { en: ['Everything you need is ready.'], kn: ['ಬೇಕಾದ ಎಲ್ಲಾ ವಿವರಗಳು ಸಿದ್ಧವಾಗಿವೆ.'] },
    error: { en: ['We couldn’t open this product. Please try again.'], kn: ['ಈ ಉತ್ಪನ್ನವನ್ನು ತೆರೆಯಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['Please confirm the variant and availability.'], kn: ['ದಯವಿಟ್ಟು ವರ್ಸನ್ ಮತ್ತು ಲಭ್ಯತೆಯನ್ನು ಪರಿಶೀಲಿಸಿ.'] },
    empty: { en: ['This product is no longer available.'], kn: ['ಈ ಉತ್ಪನ್ನ ಇನ್ನು ಲಭ್ಯವಿಲ್ಲ.'] },
  },
  cart: {
    loading: { en: ['Gathering your picks...', 'Checking your cart items...', 'Your basket is almost ready!'], kn: ['ನಿಮ್ಮ ಆಯ್ಕೆಗಳನ್ನು ಜೋಡಿಸುತ್ತಿದ್ದೇವೆ...', 'ಬುಟ್ಟಿಯ ಉತ್ಪನ್ನಗಳನ್ನು ಪರಿಶೀಲಿಸುತ್ತಿದ್ದೇವೆ...', 'ನಿಮ್ಮ ಬುಟ್ಟಿ ಸಿದ್ಧವಾಗುತ್ತಿದೆ!'] },
    success: { en: ['Added to your cart. Looking good!'], kn: ['ನಿಮ್ಮ ಬುಟ್ಟಿಗೆ ಸೇರಿಸಲಾಗಿದೆ. ತುಂಬಾ ಚೆನ್ನಾಗಿದೆ!'] },
    error: { en: ['We couldn’t update your cart. Please try once more.'], kn: ['ಬುಟ್ಟಿ ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['A cart item may have changed. Please review it.'], kn: ['ಬುಟ್ಟಿ ಉತ್ಪನ್ನ ಬದಲಾಗಿರಬಹುದು. ಪರಿಶೀಲಿಸಿ.'] },
    empty: { en: ['Your cart is waiting for something lovely!'], kn: ['ನಿಮ್ಮ ಬುಟ್ಟಿಯು ಒಂದು ಪ್ರಿಯ ಉತ್ಪನ್ನಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದೆ!'] },
  },
  checkout: {
    loading: { en: ['Preparing your checkout...', 'Good choices need just one moment...', 'Keeping the next step smooth and simple!'], kn: ['ನಿಮ್ಮ ಚೆಕ್‌ಔಟ್ ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ...', 'ಒಳ್ಳೆಯ ಆಯ್ಕೆಗಳಿಗೆ ಒಂದು ಕ್ಷಣ ಬೇಕು...', 'ಮುಂದಿನ ಹಂತವನ್ನು ಸರಳವಾಗಿ ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ!'] },
    success: { en: ['Checkout is ready. You’re all set!'], kn: ['ಚೆಕ್‌ಔಟ್ ಸಿದ್ಧವಾಗಿದೆ. ನೀವು ಸಿದ್ಧರಾಗಿದ್ದೀರಿ!'] },
    error: { en: ['We couldn’t prepare checkout. Please review and try again.'], kn: ['ಚೆಕ್‌ಔಟ್ ಸಿದ್ಧಪಡಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಪರಿಶೀಲಿಸಿ, ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['Please confirm the address and order details.'], kn: ['ದಯವಿಟ್ಟು ವಿಳಾಸ ಮತ್ತು ಆರ್ಡರ್ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'] },
    empty: { en: ['Nothing is in your checkout yet.'], kn: ['ಚೆಕ್‌ಔಟ್‌ನಲ್ಲಿ ಇನ್ನೂ ಏನೂ ಇಲ್ಲ.'] },
  },
  order: {
    loading: { en: ['Placing your order. Almost there!', 'Sending your order to the store...', 'A great choice is on its way!'], kn: ['ನಿಮ್ಮ ಆರ್ಡರ್ ಮಾಡುತ್ತಿದ್ದೇವೆ. ಎಲ್ಲವನ್ನೂ ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ!', 'ನಿಮ್ಮ ಆರ್ಡರ್ ಅಂಗಡಿಗೆ ಹೋಗುತ್ತಿದೆ...', 'ಉತ್ತಮ ಆಯ್ಕೆ ಈಗ ಸಿದ್ಧಗೊಳ್ಳುತ್ತಿದೆ!'] },
    success: { en: ['Order placed successfully. Happy shopping!', 'Great choice! Your order is confirmed.'], kn: ['ಆರ್ಡರ್ ಯಶಸ್ವಿಯಾಗಿ ಮಾಡಲಾಗಿದೆ. ಸಂತೋಷದ ಶಾಪಿಂಗ್!', 'ಉತ್ತಮ ಆಯ್ಕೆ! ನಿಮ್ಮ ಆರ್ಡರ್ ದೃಢಗೊಂಡಿದೆ.'] },
    error: { en: ['Oops! We couldn’t place that order. Please try again.'], kn: ['ಓಹ್! ಆರ್ಡರ್ ಮಾಡಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['Keep this page open until we confirm the order.'], kn: ['ಆರ್ಡರ್ ದೃಢವಾಗುವವರೆಗೆ ಈ ಪುಟವನ್ನು ತೆರೆದಿಡಿ.'] },
    empty: { en: ['Your shopping story starts here!'], kn: ['ನಿಮ್ಮ ಶಾಪಿಂಗ್ ಕಥೆ ಇಲ್ಲಿಂದ ಪ್ರಾರಂಭವಾಗುತ್ತದೆ!'] },
  },
  auth: {
    loading: { en: ['Getting your account ready...', 'Signing you in securely...', 'Just a moment. We’re preparing your space!'], kn: ['ನಿಮ್ಮ ಖಾತೆಯನ್ನು ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ...', 'ನಿಮ್ಮನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಲಾಗಿನ್ ಮಾಡುತ್ತಿದ್ದೇವೆ...', 'ಒಂದು ಕ್ಷಣ. ನಿಮ್ಮ ಸ್ಥಳವನ್ನು ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ!'] },
    success: { en: ['You’re signed in. Welcome back!'], kn: ['ನೀವು ಲಾಗಿನ್ ಆಗಿದ್ದೀರಿ. ಮತ್ತೆ ಸ್ವಾಗತ!'] },
    error: { en: ['We couldn’t sign you in. Please check the details and try again.'], kn: ['ಲಾಗಿನ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['Please keep this tab open while we connect securely.'], kn: ['ಸುರಕ್ಷಿತವಾಗಿ ಸಂಪರ್ಕಿಸುವಾಗ ಈ ಟ್ಯಾಬ್ ತೆರೆದಿಡಿ.'] },
    empty: { en: ['Sign in to continue.'], kn: ['ಮುಂದುವರಿಯಲು ಸೈನ್ ಇನ್ ಮಾಡಿ.'] },
  },
  google: {
    loading: { en: ['Connecting you securely...', 'Checking Google, the secure way...', 'Preparing your account after Google signs you in...'], kn: ['ನಿಮ್ಮನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಸಂಪರ್ಕಿಸುತ್ತಿದ್ದೇವೆ...', 'Google ಮೂಲಕ ಸುರಕ್ಷಿತವಾಗಿ ಪರಿಶೀಲಿಸುತ್ತಿದ್ದೇವೆ...', 'Google ಸೈನ್-ಇನ್ ನಂತರ ನಿಮ್ಮ ಖಾತೆಯನ್ನು ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ...'] },
    success: { en: ['Google sign-in complete. Welcome!'], kn: ['Google ಸೈನ್-ಇನ್ ಪೂರ್ಣಗೊಂಡಿದೆ. ಸ್ವಾಗತ!'] },
    error: { en: ['Google sign-in didn’t complete. Please try again.'], kn: ['Google ಸೈನ್-ಇನ್ ಪೂರ್ಣವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['Keep the Google window open until sign-in finishes.'], kn: ['ಸೈನ್-ಇನ್ ಪೂರ್ಣವಾಗುವವರೆಗೆ Google ವಿಂಡೋವನ್ನು ತೆರೆದಿಡಿ.'] },
    empty: { en: ['Choose Google to continue.'], kn: ['ಮುಂದುವರಿಯಲು Google ಅನ್ನು ಆಯ್ಕೆಮಾಡಿ.'] },
  },
  session: {
    loading: { en: ['Preparing your secure session...', 'Getting your account ready...', 'Just a moment. We’re checking securely!'], kn: ['ನಿಮ್ಮ ಸುರಕ್ಷಿತ ಸೆಷನ್ ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ...', 'ನಿಮ್ಮ ಖಾತೆಯನ್ನು ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ...', 'ಒಂದು ಕ್ಷಣ. ಸುರಕ್ಷಿತವಾಗಿ ಪರಿಶೀಲಿಸುತ್ತಿದ್ದೇವೆ!'] },
    success: { en: ['Your account is ready.'], kn: ['ನಿಮ್ಮ ಖಾತೆ ಸಿದ್ಧವಾಗಿದೆ.'] },
    error: { en: ['Your session has expired. Let’s get you signed in again.'], kn: ['ನಿಮ್ಮ ಸೆಷನ್ ಅವಧಿ ಮೀರಿದೆ. ಮತ್ತೆ ಸೈನ್ ಇನ್ ಮಾಡೋಣ.'] },
    warning: { en: ['We’re refreshing securely. Please stay with us.'], kn: ['ನಾವು ಸುರಕ್ಷಿತವಾಗಿ ನವೀಕರಿಸುತ್ತಿದ್ದೇವೆ. ದಯವಿಟ್ಟು ಕಾಯಿರಿ.'] },
    empty: { en: ['You’re browsing as a guest.'], kn: ['ನೀವು ಅತಿಥಿಯಾಗಿ ಬ್ರೌಸ್ ಮಾಡುತ್ತಿದ್ದೀರಿ.'] },
  },
  wishlist: {
    loading: { en: ['Keeping your favourites close...', 'Saving a little inspiration...', 'Updating your wishlist!'], kn: ['ನಿಮ್ಮ ಮೆಚ್ಚಿನವುಗಳನ್ನು ಸಮೀಪಿಸಿಡುತ್ತಿದ್ದೇವೆ...', 'ಪ್ರಿಯ ಉತ್ಪನ್ನಗಳನ್ನು ಉಳಿಸುತ್ತಿದ್ದೇವೆ...', 'ನಿಮ್ಮ ಇಚ್ಛಾಪಟ್ಟಿಯನ್ನು ನವೀಕರಿಸುತ್ತಿದ್ದೇವೆ!'] },
    success: { en: ['Your wishlist just got better!'], kn: ['ನಿಮ್ಮ ಇಚ್ಛಾಪಟ್ಟಿಯು ಇನ್ನಷ್ಟು ಚೆನ್ನಾಗಿದೆ!'] },
    error: { en: ['We couldn’t update the wishlist. Please try again.'], kn: ['ಇಚ್ಛಾಪಟ್ಟಿ ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['Your wishlist can hold up to 200 favourites.'], kn: ['ಇಚ್ಛಾಪಟ್ಟಿಯಲ್ಲಿ 200 ಉತ್ಪನ್ನಗಳನ್ನಷ್ಟು ಉಳಿಸಬಹುದು.'] },
    empty: { en: ['Nothing saved yet. Let’s find your favourites!'], kn: ['ಇನ್ನೂ ಏನೂ ಉಳಿಸಿಲ್ಲ. ನಿಮ್ಮ ಮೆಚ್ಚಿನವುಗಳನ್ನು ಹುಡುದೋಣ!'] },
  },
  signout: {
    loading: { en: ['Signing you out. Take care!', 'Wrapping things up for you...', 'Until next time, happy shopping!'], kn: ['ನಿಮ್ಮನ್ನು ಸೈನ್ ಔಟ್ ಮಾಡುತ್ತಿದ್ದೇವೆ. ಕಾಳಜಿ ವಹಿಸಿ!', 'ನಿಮಗಾಗಿ ಎಲ್ಲವನ್ನೂ ಮುಗಿಸುತ್ತಿದ್ದೇವೆ...', 'ಮುಂದಿನ ವೇಳೆಗೆ ಸಂತೋಷದ ಶಾಪಿಂಗ್ ಇರಲಿ!'] },
    success: { en: ['You’re signed out. See you again soon!'], kn: ['ನೀವು ಸೈನ್ ಔಟ್ ಆಗಿದ್ದೀರಿ. ಶೀಘ್ರದಲ್ಲೇ ಮತ್ತೆ ಭೇಟಿಯಾಗೋಣ!'] },
    error: { en: ['We couldn’t sign you out safely. Please try again.'], kn: ['ಸುರಕ್ಷಿತವಾಗಿ ಸೈನ್ ಔಟ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['Your secure session is ending.'], kn: ['ನಿಮ್ಮ ಸುರಕ್ಷಿತ ಸೆಷನ್ ಮುಕ್ತಾಯವಾಗುತ್ತಿದೆ.'] },
    empty: { en: ['You’re already signed out.'], kn: ['ನೀವು ಈಗಾಗಲೇ ಸೈನ್ ಔಟ್ ಆಗಿದ್ದೀರಿ.'] },
  },
  general: {
    loading: { en: ['Just a moment. We’re on it!', 'Good things take a moment!', 'We’re checking that for you...'], kn: ['ಒಂದು ಕ್ಷಣ. ನಾವು ಕೆಲಸ ಮಾಡುತ್ತಿದ್ದೇವೆ!', 'ಒಳ್ಳೆಯ ಕೆಲಸಕ್ಕೆ ಸ್ವಲ್ಪ ಸಮಯ ಬೇಕು!', 'ನಿಮಗಾಗಿ ಪರಿಶೀಲಿಸುತ್ತಿದ್ದೇವೆ...'] },
    success: { en: ['Done. You’re all set!'], kn: ['ಮುಗಿಯಿತು. ನೀವು ಸಿದ್ಧರಾಗಿದ್ದೀರಿ!'] },
    error: { en: ['Oops! We couldn’t complete that request. Please try again.'], kn: ['ಓಹ್! ವಿನಂತಿ ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'] },
    warning: { en: ['Please review this before continuing.'], kn: ['ಮುಂದುವರಿಯುವ ಮೊದಲು ಇದನ್ನು ಪರಿಶೀಲಿಸಿ.'] },
    empty: { en: ['Nothing to show just yet.'], kn: ['ಇನ್ನು ತೋರಿಸಲು ಏನೂ ಇಲ್ಲ.'] },
  },
};

function getRecentKey(operation: HyloOperation, kind: HyloMessageKind, locale: HyloLocale): string {
  return `hylo_message_${locale}_${operation}_${kind}`;
}

export function getHyloMessage(
  operation: HyloOperation,
  kind: HyloMessageKind,
  locale: HyloLocale,
  randomSeed = 0
): string {
  const variants = messages[operation]?.[kind]?.[locale] || messages.general[kind][locale];
  if (variants.length === 1) return variants[0];

  let recent = '';
  if (typeof window !== 'undefined') {
    recent = window.sessionStorage.getItem(getRecentKey(operation, kind, locale)) || '';
  }
  const choices = variants.filter((variant) => variant !== recent);
  const index = choices.length > 0
    ? Math.abs(randomSeed) % choices.length
    : 0;
  const selected = choices[index] || variants[0];
  if (typeof window !== 'undefined') {
    window.sessionStorage.setItem(getRecentKey(operation, kind, locale), selected);
  }
  return selected;
}
