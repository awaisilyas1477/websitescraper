const axios = require('axios');
const cheerio = require('cheerio');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

// Configuration
const TRACKING_ID = process.env.TRACKING_ID || "RGL167066715";
const BASE_URL = "https://ep.gov.pk";
const TRACK_URL = `${BASE_URL}/track.asp`;
const TRACK_API_URL = `${BASE_URL}/emtts/EPTrack_Live.aspx`;

/**
 * Validates that the tracking ID is exactly 12 characters (digits or alphanumeric)
 * @param {string} trackingId - The tracking ID to validate
 * @throws {Error} If tracking ID is invalid
 */
function validateTrackingId(trackingId) {
    if (!trackingId || typeof trackingId !== 'string') {
        throw new Error('Tracking ID must be a string');
    }
    
    // Remove any whitespace
    trackingId = trackingId.trim();
    
    // Check if it's exactly 12 characters (alphanumeric)
    if (!/^[A-Za-z0-9]{12}$/.test(trackingId)) {
        throw new Error(`Tracking ID must be exactly 12 alphanumeric characters. Received: "${trackingId}" (${trackingId.length} characters)`);
    }
    
    return trackingId;
}

/**
 * Fetches the tracking results from the iframe endpoint
 * Based on the HTML structure, tracking data is loaded in an iframe from EPTrack_Live.aspx
 * @param {string} trackingId - The 11-digit tracking ID
 * @returns {Promise<string>} HTML content of the tracking results page
 */
async function fetchTrackingPage(trackingId) {
    const headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1',
        'Referer': `${BASE_URL}/track.asp`
    };

    try {
        console.log(`Fetching tracking information for ID: ${trackingId}...`);
        
        // Primary method: Fetch directly from the iframe endpoint
        // The iframe src is: EPTrack_Live.aspx?ArticleIDz={trackingId}
        const apiUrl = `${TRACK_API_URL}?ArticleIDz=${trackingId}`;
        console.log(`Attempting to fetch from: ${apiUrl}`);
        
        const response = await axios.get(apiUrl, {
            headers: headers,
            timeout: 30000,
            validateStatus: function (status) {
                return status >= 200 && status < 400; // Accept 2xx and 3xx
            }
        });
        
        console.log(`✓ Successfully fetched from iframe endpoint (Status: ${response.status})`);
        return response.data;
        
    } catch (error) {
        console.log(`Direct iframe fetch failed: ${error.message}`);
        console.log('Attempting form submission as fallback...');
        
        // Fallback method: Submit form to track.asp
        try {
            const formData = new URLSearchParams();
            formData.append('textfieldz', trackingId);
            // Note: The form also has a submit button 'B1', but we'll just send the field
            
            const response = await axios.post(TRACK_URL, formData.toString(), {
                headers: {
                    ...headers,
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Origin': BASE_URL
                },
                timeout: 30000,
                maxRedirects: 5,
                validateStatus: function (status) {
                    return status >= 200 && status < 400;
                }
            });
            
            // If form submission returns the main page, try to extract iframe URL and fetch it
            const $ = cheerio.load(response.data);
            const iframe = $('#iframetrack');
            if (iframe.length > 0) {
                const iframeSrc = iframe.attr('src');
                if (iframeSrc && iframeSrc.includes('ArticleIDz=')) {
                    console.log('Found iframe in response, fetching iframe content...');
                    const iframeUrl = iframeSrc.startsWith('http') ? iframeSrc : `${BASE_URL}${iframeSrc}`;
                    const iframeResponse = await axios.get(iframeUrl, { headers, timeout: 30000 });
                    return iframeResponse.data;
                }
            }
            
            console.log(`✓ Form submission successful (Status: ${response.status})`);
            return response.data;
            
        } catch (postError) {
            throw new Error(`Failed to fetch tracking page. Direct fetch error: ${error.message}. Form submission error: ${postError.message}`);
        }
    }
}

/**
 * Extracts tracking data from HTML using Cheerio
 * Handles ASP.NET GridView, tables, labels, and various HTML structures
 * @param {string} html - HTML content to parse
 * @returns {Object} Extracted tracking data
 */
function extractTrackingData(html) {
    const $ = cheerio.load(html);
    const data = {};
    
    // Remove script and style tags to clean up text extraction
    $('script, style, noscript').remove();
    
    // Method 1: Extract data from HTML tables (most common structure)
    $('table').each((index, table) => {
        const $table = $(table);
        const rows = $table.find('tr');
        
        rows.each((i, row) => {
            const $row = $(row);
            const cells = $row.find('td, th');
            
            if (cells.length >= 2) {
                // Try label-value pairs
                const label = $(cells[0]).text().trim().replace(/\s+/g, ' ');
                const value = $(cells[1]).text().trim().replace(/\s+/g, ' ');
                
                if (label && value && label.length < 100 && value.length < 500) {
                    const normalizedLabel = normalizeLabel(label);
                    if (normalizedLabel && !data[normalizedLabel]) {
                        data[normalizedLabel] = value;
                    }
                }
            } else if (cells.length === 1) {
                // Single cell might contain combined label:value
                const cellText = $(cells[0]).text().trim();
                const colonMatch = cellText.match(/^([^:]+):\s*(.+)$/);
                if (colonMatch) {
                    const normalizedLabel = normalizeLabel(colonMatch[1]);
                    if (normalizedLabel && !data[normalizedLabel]) {
                        data[normalizedLabel] = colonMatch[2].trim();
                    }
                }
            }
        });
    });
    
    // Method 2: Extract from ASP.NET labels and spans (common in .NET apps)
    $('span[id*="lbl"], label, span.label, .label').each((index, element) => {
        const $el = $(element);
        const text = $el.text().trim();
        const id = $el.attr('id') || '';
        const forAttr = $el.attr('for') || '';
        
        if (text && text.length < 200) {
            // Try to find associated value (next sibling or parent's next element)
            let value = '';
            const $next = $el.next();
            if ($next.length && $next.text().trim()) {
                value = $next.text().trim();
            } else {
                const $parent = $el.parent();
                const $siblings = $parent.children();
                const currentIndex = $siblings.index($el);
                if (currentIndex >= 0 && currentIndex < $siblings.length - 1) {
                    value = $($siblings[currentIndex + 1]).text().trim();
                }
            }
            
            if (value) {
                const labelText = text.replace(/[:\s]+$/, '');
                const normalizedLabel = normalizeLabel(labelText);
                if (normalizedLabel && !data[normalizedLabel]) {
                    data[normalizedLabel] = value;
                }
            }
            
            // Also store by ID if it looks meaningful
            if (id && id.includes('lbl')) {
                const idKey = id.replace(/lbl|Lbl|LBL/g, '').toLowerCase();
                if (idKey && !data[idKey]) {
                    data[idKey] = text;
                }
            }
        }
    });
    
    // Method 3: Extract from div structures (label-value pairs)
    $('div').each((index, div) => {
        const $div = $(div);
        const text = $div.text().trim();
        
        // Look for patterns like "Label: Value" or "Label - Value"
        const patterns = [
            /^([^:：]+)[:：]\s*(.+)$/m,  // Colon separator
            /^([^-]+)\s*-\s*(.+)$/m,     // Dash separator
        ];
        
        patterns.forEach(pattern => {
            const match = text.match(pattern);
            if (match && match[1] && match[2]) {
                const label = match[1].trim();
                const value = match[2].trim();
                if (label.length < 50 && value.length < 500) {
                    const normalizedLabel = normalizeLabel(label);
                    if (normalizedLabel && !data[normalizedLabel]) {
                        data[normalizedLabel] = value;
                    }
                }
            }
        });
    });
    
    // Method 4: Extract specific fields by searching for common patterns in text
    const allText = $('body').text().replace(/\s+/g, ' ');
    
    const fieldMappings = {
        'shipment_status': ['status', 'shipment status', 'current status', 'tracking status', 'article status'],
        'customer_name': ['customer name', 'name', 'consignee', 'recipient', 'receiver', 'addressee'],
        'origin': ['origin', 'from', 'origin office', 'origin city', 'origin post office', 'posted from'],
        'destination': ['destination', 'to', 'destination office', 'destination city', 'destination post office', 'delivery to'],
        'booking_date': ['booking date', 'date of booking', 'posted on', 'posted date', 'booking on', 'date posted'],
        'delivery_date': ['delivery date', 'delivered on', 'delivered date', 'date of delivery', 'delivered'],
        'remarks': ['remarks', 'comment', 'note', 'description', 'details', 'tracking details'],
        'article_id': ['article id', 'tracking id', 'article number', 'tracking number'],
        'weight': ['weight', 'article weight', 'package weight'],
        'service_type': ['service type', 'service', 'mail type', 'article type']
    };
    
    Object.keys(fieldMappings).forEach(key => {
        if (!data[key]) {
            fieldMappings[key].forEach(term => {
                // Try various patterns
                const patterns = [
                    new RegExp(`${term}[\\s:：-]+([^\\n\\r]{1,200})`, 'i'),
                    new RegExp(`${term}[\\s:：-]+([^\\n\\r]{1,200})`, 'i'),
                ];
                
                patterns.forEach(pattern => {
                    const match = allText.match(pattern);
                    if (match && match[1]) {
                        const value = match[1].trim();
                        if (value && value.length > 0 && value.length < 300) {
                            data[key] = value;
                        }
                    }
                });
            });
        }
    });
    
    // Method 5: Extract from input fields and hidden fields
    $('input[type="hidden"], input[value]').each((index, input) => {
        const $input = $(input);
        const name = $input.attr('name') || $input.attr('id') || '';
        const value = $input.attr('value') || $input.val() || '';
        
        if (name && value && value.length < 200) {
            const normalizedName = normalizeLabel(name);
            if (normalizedName && !data[normalizedName]) {
                data[normalizedName] = value;
            }
        }
    });
    
    // Method 6: Extract article ID from URL or page
    const articleIdMatch = html.match(/ArticleID[z]?[=:]?\s*(\d{12})/i);
    if (articleIdMatch && articleIdMatch[1]) {
        data.article_id = articleIdMatch[1];
        data.tracking_id = articleIdMatch[1];
    }
    
    // Clean up empty values and normalize
    const cleanedData = {};
    Object.keys(data).forEach(key => {
        if (data[key] && String(data[key]).trim().length > 0) {
            cleanedData[key] = String(data[key]).trim();
        }
    });
    
    return cleanedData;
}

/**
 * Normalizes label text to a consistent key format
 * @param {string} label - Raw label text
 * @returns {string} Normalized label key
 */
function normalizeLabel(label) {
    if (!label || typeof label !== 'string') return null;
    
    return label
        .replace(/[:\-–—]/g, ' ')           // Replace separators with space
        .replace(/\s+/g, ' ')                 // Normalize whitespace
        .trim()
        .toLowerCase()
        .replace(/[^\w\s]/g, '')             // Remove special chars
        .replace(/\s+/g, '_')                 // Replace spaces with underscores
        .replace(/_+/g, '_')                  // Remove duplicate underscores
        .replace(/^_|_$/g, '');               // Remove leading/trailing underscores
}

/**
 * Generates an HTML table from the scraped data
 * @param {Object} data - The scraped tracking data
 * @param {string} trackingId - The tracking ID used
 * @returns {string} HTML content
 */
function generateHTMLTable(data, trackingId) {
    const rows = Object.entries(data)
        .map(([key, value]) => {
            const formattedKey = key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
            return `
        <tr>
            <td><strong>${escapeHtml(formattedKey)}</strong></td>
            <td>${escapeHtml(String(value))}</td>
        </tr>`;
        })
        .join('');
    
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Pakistan Post Tracking Results - ${trackingId}</title>
    <style>
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            margin: 0;
            padding: 20px;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
        }
        .container {
            max-width: 1200px;
            margin: 0 auto;
            background: white;
            border-radius: 10px;
            box-shadow: 0 10px 40px rgba(0,0,0,0.2);
            overflow: hidden;
        }
        .header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 30px;
            text-align: center;
        }
        .header h1 {
            margin: 0;
            font-size: 2em;
        }
        .header p {
            margin: 10px 0 0 0;
            opacity: 0.9;
        }
        .content {
            padding: 30px;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 20px;
        }
        th {
            background: #f8f9fa;
            padding: 15px;
            text-align: left;
            border-bottom: 2px solid #667eea;
            color: #333;
            font-size: 1.1em;
        }
        td {
            padding: 12px 15px;
            border-bottom: 1px solid #e0e0e0;
        }
        tr:hover {
            background: #f8f9fa;
        }
        .no-data {
            text-align: center;
            padding: 40px;
            color: #666;
            font-size: 1.2em;
        }
        .timestamp {
            text-align: center;
            color: #666;
            margin-top: 20px;
            font-size: 0.9em;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>📦 Pakistan Post Tracking Results</h1>
            <p>Tracking ID: ${escapeHtml(trackingId)}</p>
        </div>
        <div class="content">
            ${Object.keys(data).length > 0 ? `
            <table>
                <thead>
                    <tr>
                        <th>Field</th>
                        <th>Value</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows}
                </tbody>
            </table>
            ` : '<div class="no-data">No tracking data found</div>'}
            <div class="timestamp">
                Generated on: ${new Date().toLocaleString()}
            </div>
        </div>
    </div>
</body>
</html>`;
}

/**
 * Escapes HTML special characters
 * @param {string} text - Text to escape
 * @returns {string} Escaped text
 */
function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return String(text).replace(/[&<>"']/g, m => map[m]);
}

/**
 * Main scraper function
 */
async function main() {
    try {
        // Validate tracking ID
        const trackingId = validateTrackingId(TRACKING_ID);
        console.log(`✓ Tracking ID validated: ${trackingId}`);
        
        // Fetch the tracking page
        const html = await fetchTrackingPage(trackingId);
        console.log('✓ Tracking page fetched successfully');
        
        // Save raw HTML for debugging (optional)
        const outputDir = path.join(__dirname, 'output');
        if (!fs.existsSync(outputDir)) {
            fs.mkdirSync(outputDir, { recursive: true });
        }
        const rawHtmlPath = path.join(outputDir, 'raw_response.html');
        fs.writeFileSync(rawHtmlPath, html, 'utf8');
        console.log(`✓ Raw HTML saved to: ${rawHtmlPath} (for debugging)`);
        
        // Extract data
        const trackingData = extractTrackingData(html);
        console.log(`✓ Extracted ${Object.keys(trackingData).length} data fields`);
        
        // Print to console
        console.log('\n=== TRACKING DATA ===');
        console.log('Tracking ID:', trackingId);
        console.log('---');
        Object.entries(trackingData).forEach(([key, value]) => {
            console.log(`${key}: ${value}`);
        });
        console.log('===================\n');
        
        // Generate HTML table
        const htmlOutput = generateHTMLTable(trackingData, trackingId);
        
        // Save HTML file
        const outputPath = path.join(outputDir, 'result.html');
        fs.writeFileSync(outputPath, htmlOutput, 'utf8');
        console.log(`✓ HTML table saved to: ${outputPath}`);
        
    } catch (error) {
        console.error('❌ Error:', error.message);
        process.exit(1);
    }
}

// Run the scraper
if (require.main === module) {
    main();
}

module.exports = {
    validateTrackingId,
    fetchTrackingPage,
    extractTrackingData,
    generateHTMLTable
};

