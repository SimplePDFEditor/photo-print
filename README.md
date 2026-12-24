# Photo Print

A small website that prints photos at real sizes (4 × 6 in, 5 × 7 in, wallet, passport or custom) on A4 paper with a home printer. It works on phones and computers.

- Put several photos on one sheet, in mixed sizes. They are arranged to save paper, and you can drag them.
- Fill the size and adjust the crop, or show the whole photo.
- Print thin cut lines, or turn them off in Settings.
- Photos never leave the device. The page's security policy blocks it from sending data anywhere.

## Why it makes a PDF

Browsers add margins and shrink web pages when they print, and iPhones only partly support page sizes set by a website. The site builds an A4 PDF in the browser instead, with every photo at its exact size.

A phone or printer can still shrink a PDF. Settings has a test page with a 150 mm line: print it, measure the line, and type in the result. Later prints are corrected by that amount.

## Run it

There is no build step.

    npm start      # serves the folder on http://localhost:8080
    npm test       # checks the arranging and the PDF sizes

## Publish it on GitHub Pages

GitHub Pages needs a public repository, or a paid GitHub plan for a private one.

1. In **Settings → General**, change the visibility to public.
2. In **Settings → Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.
