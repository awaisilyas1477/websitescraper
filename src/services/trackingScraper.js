/**
 * Tracking scraper service
 * Handles scraping of Pakistan Post tracking information
 */

const axios = require('axios');
const cheerio = require('cheerio');
const config = require('../../config');
const logger = require('../utils/logger');
const { validateTrackingId } = require('../utils/validator');

/**
 * Fetches the tracking results page from Pakistan Post
 * @param {string} trackingId - The 12-character alphanumeric tracking ID
 * @returns {Promise<string>} HTML content of the tracking results page
 */
async function fetchTrackingPage(trackingId) {
    const validation = validateTrackingId(trackingId);
    if (!validation.valid) {
        throw new Error(validation.error);
    }
    
    const validTrackingId = validation.trackingId;
    const headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1',
        'Referer': `${config.tracking.baseUrl}/track.asp`
    };

    let lastError = null;
    
    // Try direct API endpoint first
    try {
        const apiUrl = `${config.tracking.apiUrl}?ArticleIDz=${validTrackingId}`;
        logger.debug(`Attempting to fetch from: ${apiUrl}`);
        
        const response = await axios.get(apiUrl, {
            headers: headers,
            timeout: config.tracking.timeout,
            validateStatus: function (status) {
                return status >= 200 && status < 400;
            }
        });
        
        logger.debug(`Successfully fetched from iframe endpoint (Status: ${response.status})`);
        return response.data;
        
    } catch (error) {
        lastError = error;
        logger.debug(`Direct iframe fetch failed: ${error.message}`);
    }
    
    // Fallback: Try form submission
    try {
        logger.debug('Attempting form submission as fallback...');
        const formData = new URLSearchParams();
        formData.append('textfieldz', validTrackingId);
        
        const response = await axios.post(config.tracking.trackUrl, formData.toString(), {
            headers: {
                ...headers,
                'Content-Type': 'application/x-www-form-urlencoded',
                'Origin': config.tracking.baseUrl
            },
            timeout: config.tracking.timeout,
            maxRedirects: 5,
            validateStatus: function (status) {
                return status >= 200 && status < 400;
            }
        });
        
        // Try to extract iframe URL from response
        const $ = cheerio.load(response.data);
        const iframe = $('#iframetrack');
        if (iframe.length > 0) {
            const iframeSrc = iframe.attr('src');
            if (iframeSrc && iframeSrc.includes('ArticleIDz=')) {
                logger.debug('Found iframe in response, fetching iframe content...');
                const iframeUrl = iframeSrc.startsWith('http') 
                    ? iframeSrc 
                    : `${config.tracking.baseUrl}${iframeSrc}`;
                const iframeResponse = await axios.get(iframeUrl, { 
                    headers, 
                    timeout: config.tracking.timeout 
                });
                return iframeResponse.data;
            }
        }
        
        logger.debug(`Form submission successful (Status: ${response.status})`);
        return response.data;
        
    } catch (error) {
        lastError = error;
        logger.debug(`Form submission failed: ${error.message}`);
    }
    
    throw new Error(`Failed to fetch tracking page. Last error: ${lastError?.message || 'Unknown error'}`);
}

/**
 * Normalizes label text to a consistent key format
 * @param {string} label - Raw label text
 * @returns {string|null} Normalized label key
 */
function normalizeLabel(label) {
    if (!label || typeof label !== 'string') return null;
    
    return label
        .replace(/[:\-–—]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase()
        .replace(/[^\w\s]/g, '')
        .replace(/\s+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '');
}

/**
 * Extracts tracking data from HTML using Cheerio
 * @param {string} html - HTML content to parse
 * @param {string} trackingId - The tracking ID (for fallback)
 * @returns {Object} Extracted tracking data
 */
function extractTrackingData(html, trackingId) {
    const $ = cheerio.load(html);
    const data = {};
    
    // Remove script and style tags
    $('script, style, noscript').remove();
    
    // Method 1: Extract from HTML tables
    $('table').each((index, table) => {
        const $table = $(table);
        const rows = $table.find('tr');
        
        rows.each((i, row) => {
            const $row = $(row);
            const cells = $row.find('td, th');
            
            if (cells.length >= 2) {
                const label = $(cells[0]).text().trim().replace(/\s+/g, ' ');
                const value = $(cells[1]).text().trim().replace(/\s+/g, ' ');
                
                if (label && value && label.length < 100 && value.length < 500) {
                    const normalizedLabel = normalizeLabel(label);
                    if (normalizedLabel && !data[normalizedLabel]) {
                        data[normalizedLabel] = value;
                    }
                }
            } else if (cells.length === 1) {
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
    
    // Method 2: Extract from ASP.NET labels and spans
    $('span[id*="lbl"], label, span.label, .label').each((index, element) => {
        const $el = $(element);
        const text = $el.text().trim();
        const id = $el.attr('id') || '';
        
        if (text && text.length < 200) {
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
            
            if (id && id.includes('lbl')) {
                const idKey = id.replace(/lbl|Lbl|LBL/g, '').toLowerCase();
                if (idKey && !data[idKey]) {
                    data[idKey] = text;
                }
            }
        }
    });
    
    // Method 3: Extract from div structures
    $('div').each((index, div) => {
        const $div = $(div);
        const text = $div.text().trim();
        
        const patterns = [
            /^([^:：]+)[:：]\s*(.+)$/m,
            /^([^-]+)\s*-\s*(.+)$/m,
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
    
    // Method 4: Extract specific fields by searching text patterns
    const allText = $('body').text().replace(/\s+/g, ' ');
    
    const fieldMappings = {
        'shipment_status': ['status', 'shipment status', 'current status', 'tracking status', 'article status'],
        'customer_name': ['customer name', 'name', 'consignee', 'recipient', 'receiver', 'addressee'],
        'origin': ['origin', 'from', 'origin office', 'origin city', 'origin post office', 'posted from'],
        'destination': ['destination', 'to', 'destination office', 'destination city', 'destination post office', 'delivery to'],
        'booking_date': ['booking date', 'date of booking', 'posted on', 'posted date', 'booking on', 'date posted'],
        'delivery_date': ['delivery date', 'delivered on', 'delivered date', 'date of delivery', 'delivered'],
        'remarks': ['remarks', 'comment', 'note', 'description', 'details', 'tracking details'],
        'weight': ['weight', 'article weight', 'package weight'],
        'service_type': ['service type', 'service', 'mail type', 'article type']
    };
    
    Object.keys(fieldMappings).forEach(key => {
        if (!data[key]) {
            fieldMappings[key].forEach(term => {
                const pattern = new RegExp(`${term}[\\s:：-]+([^\\n\\r]{1,200})`, 'i');
                const match = allText.match(pattern);
                if (match && match[1]) {
                    const value = match[1].trim();
                    if (value && value.length > 0 && value.length < 300) {
                        data[key] = value;
                    }
                }
            });
        }
    });
    
    // Method 5: Extract from input fields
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
    
    // Set article_id and tracking_id
    const articleIdMatch = html.match(/ArticleID[z]?[=:]?\s*(\d{12})/i);
    if (articleIdMatch && articleIdMatch[1]) {
        data.article_id = articleIdMatch[1];
        data.tracking_id = articleIdMatch[1];
    } else {
        data.article_id = trackingId;
        data.tracking_id = trackingId;
    }
    
    // Clean up empty values
    const cleanedData = {};
    Object.keys(data).forEach(key => {
        if (data[key] && String(data[key]).trim().length > 0) {
            cleanedData[key] = String(data[key]).trim();
        }
    });
    
    return cleanedData;
}

/**
 * Scrapes tracking information for a given tracking ID
 * @param {string} trackingId - The 12-character alphanumeric tracking ID
 * @returns {Promise<Object>} Scraped tracking data
 */
async function scrapeTrackingInfo(trackingId) {
    try {
        logger.info(`Scraping tracking information for: ${trackingId}`);
        
        // Validate tracking ID
        const validation = validateTrackingId(trackingId);
        if (!validation.valid) {
            throw new Error(validation.error);
        }
        
        const validTrackingId = validation.trackingId;
        
        // Fetch the tracking page
        const html = await fetchTrackingPage(validTrackingId);
        
        // Extract data
        const trackingData = extractTrackingData(html, validTrackingId);
        
        logger.info(`Successfully scraped ${Object.keys(trackingData).length} fields for ${validTrackingId}`);
        
        return trackingData;
    } catch (error) {
        logger.error(`Error scraping tracking info for ${trackingId}:`, error);
        throw error;
    }
}

module.exports = {
    scrapeTrackingInfo,
    fetchTrackingPage,
    extractTrackingData,
};

