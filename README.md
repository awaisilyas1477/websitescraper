# Pakistan Post Tracking Scraper

A Node.js web scraper for Pakistan Post tracking information using Cheerio and Axios.

## Features

- ✅ Validates tracking ID (must be exactly 12 digits)
- ✅ Fetches tracking information from ep.gov.pk
- ✅ Extracts shipment details using Cheerio
- ✅ Displays results in console
- ✅ Generates beautiful HTML table output
- ✅ Clean, maintainable code structure

## Installation

1. Install dependencies:
```bash
npm install
```

2. Configure your tracking ID:
   - Copy `.env.example` to `.env`
   - Update `TRACKING_ID` with your 12-digit tracking number

## Usage

### Method 1: Using Environment Variable

1. Set your tracking ID in `.env` file:
```
TRACKING_ID=12345678901
```

2. Run the scraper:
```bash
npm start
```

### Method 2: Direct Code Modification

Edit `scraper.js` and change the default value:
```javascript
const TRACKING_ID = process.env.TRACKING_ID || "123456789012";
```

## Output

- **Console**: All scraped data is printed to the console
- **HTML File**: A formatted HTML table is saved to `output/result.html`
- **Raw HTML**: The raw response HTML is saved to `output/raw_response.html` for debugging purposes

## Extracted Fields

The scraper attempts to extract:
- Shipment Status
- Customer Name
- Origin
- Destination
- Booking Date
- Delivery Date
- Remarks
- All other available data from the tracking page

## Notes

- The scraper uses multiple strategies to extract data (tables, text patterns, element IDs/classes)
- You may need to adjust CSS selectors in `extractTrackingData()` based on the actual HTML structure of the results page
- The scraper includes proper error handling and validation

## Dependencies

- `axios`: HTTP client for making requests
- `cheerio`: Server-side jQuery implementation for DOM parsing
- `dotenv`: Environment variable management

## License

ISC

