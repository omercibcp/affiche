# Start Affiche

## 1. Get your free TMDB key (once, on a computer)

1. Create an account on https://www.themoviedb.org and confirm it from the email you receive.
2. Open your account settings and click **API** in the menu on the left.
3. Ask for a key, for personal use (Developer). For the web address, `http://localhost:8787` will do. Describe it honestly: a personal app to choose what to watch.
4. Accept the terms. Copy the **API Key** (32 characters). The longer **API Read Access Token** works too.

Treat the key like a password. It is free for non-commercial use.

## 2. Open it on the PC

1. Double-click `start.bat`. A small black window opens, then your browser.
2. At the bottom of the page, click **About**, paste the key, then **Save and load**.
3. To stop, close the black window.

If Windows warns about `start.bat`, that is because it came from the internet. You can read it in Notepad first.

## 3. Open it on the phone

1. On the PC, double-click `start-phone-and-tv.bat` instead. If Windows asks, allow **private networks** only.
2. Connect the phone to the same Wi-Fi and open the address shown in the black window, for example `http://192.168.1.20:8787`.
3. Paste the key once. In Chrome, menu, **Add to Home screen** gives you a shortcut.

The PC must stay on. To install a real app that works without the PC, the folder has to be on an https address of your own.

## 4. Open it on the Fire TV

1. Start `start-phone-and-tv.bat` on the PC.
2. On the Fire TV, open **Apps**, then **Internet** (Amazon Silk).
3. Type the same address, then the key. Use the 32-character key here: it is shorter.

## Why an address like localhost:8787?

`localhost` means "this computer": nothing is put online. Opened as a plain file, the page could not reliably remember your key and favourites or open without a connection. Browsers only allow that for a real address.

Each device keeps its own key and favourites.
