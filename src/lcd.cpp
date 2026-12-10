#include "lcd.h"
#include "Arduino.h"

LiquidCrystal_I2C lcd(LCD_ADDR, LCD_COLS, LCD_ROWS);

static uint8_t current_page = 0;
static unsigned long last_page_switch = 0;
static const unsigned long PAGE_SWITCH_INTERVAL = 2000; // 2 giây

static void lcd_display_page_0(float temp, float humi);
static void lcd_display_page_1(int soil, bool wifi_connected);

void lcd_init()
{
    lcd.init();
    lcd.backlight();
    lcd.print("Smart Farm");
    delay(1500);
    lcd.clear();
}

void lcd_update(float temp, float humi, int soil, bool wifi_connected)
{
    // Tự động chuyển page mỗi 2 giây
    unsigned long current_time = millis();
    if (current_time - last_page_switch >= PAGE_SWITCH_INTERVAL)
    {
        last_page_switch = current_time;
        current_page = (current_page + 1) % 2;
        lcd.clear();
    }

    if (current_page == 0)
    {
        lcd_display_page_0(temp, humi);
    }
    else
    {
        lcd_display_page_1(soil, wifi_connected);
    }
}

static void lcd_display_page_0(float temp, float humi)
{
    // Page 0: Hiển thị nhiệt độ và độ ẩm
    lcd.setCursor(0, 0);
    lcd.print("T:");
    lcd.print(temp, 1);
    lcd.print("C");

    lcd.setCursor(0, 1);
    lcd.print("H:");
    lcd.print(humi, 1);
    lcd.print("%");
}

static void lcd_display_page_1(int soil, bool wifi_connected)
{
    // Page 1: Hiển thị soil và status wifi
    // Chuyển đổi giá trị soil (0-4095) thành phần trăm (0-100%)
    uint8_t soil_percent = map(soil, 0, 4095, 0, 100);

    lcd.setCursor(0, 0);
    lcd.print("Soil:");
    lcd.print(soil_percent);
    lcd.print("%");

    lcd.setCursor(0, 1);
    lcd.print("WiFi:");
    if (wifi_connected)
    {
        lcd.print("OK");
    }
    else
    {
        lcd.print("LOST");
    }
}

void lcd_clear()
{
    lcd.clear();
}
