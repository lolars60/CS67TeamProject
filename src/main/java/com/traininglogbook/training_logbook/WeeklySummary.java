package com.traininglogbook.training_logbook;

import java.util.Map;

// Holds the weekly stats returned by GET /api/runs/summary  to send to browser as html
public class WeeklySummary {

    private double totalMileage;
    private int sessionCount;
    private int amCount;
    private int pmCount;
    private double longestRun;
    private String averagePace;
    private String totalTimeFormatted;
    private int goalPercentage;
    private Map<String, Double> dailyTotals;
    private double totalSleepHours;
    private int ptCount;
    private int coreCount;
    private int liftCount;
    private double totalCrossTrainMinutes;
    private int clearedDaysCount;
    private Map<String, Double> shoeMileageTotals;

    // Empty constructor needed by Spring Boot for JSON
    public WeeklySummary() {
    }

    // Builds a WeeklySummary with core running stats
    public WeeklySummary(
            double totalMileage,
            int sessionCount,
            int amCount,
            int pmCount,
            double longestRun,
            String averagePace,
            String totalTimeFormatted,
            int goalPercentage,
            Map<String, Double> dailyTotals) {
        this.totalMileage = totalMileage;
        this.sessionCount = sessionCount;
        this.amCount = amCount;
        this.pmCount = pmCount;
        this.longestRun = longestRun;
        this.averagePace = averagePace;
        this.totalTimeFormatted = totalTimeFormatted;
        this.goalPercentage = goalPercentage;
        this.dailyTotals = dailyTotals;
    }

    public double getTotalMileage() {
        return totalMileage;
    }

    public void setTotalMileage(double totalMileage) {
        this.totalMileage = totalMileage;
    }

    public int getSessionCount() {
        return sessionCount;
    }

    public void setSessionCount(int sessionCount) {
        this.sessionCount = sessionCount;
    }

    public int getAmCount() {
        return amCount;
    }

    public void setAmCount(int amCount) {
        this.amCount = amCount;
    }

    public int getPmCount() {
        return pmCount;
    }

    public void setPmCount(int pmCount) {
        this.pmCount = pmCount;
    }

    public double getLongestRun() {
        return longestRun;
    }

    public void setLongestRun(double longestRun) {
        this.longestRun = longestRun;
    }

    public String getAveragePace() {
        return averagePace;
    }

    public void setAveragePace(String averagePace) {
        this.averagePace = averagePace;
    }

    public String getTotalTimeFormatted() {
        return totalTimeFormatted;
    }

    public void setTotalTimeFormatted(String totalTimeFormatted) {
        this.totalTimeFormatted = totalTimeFormatted;
    }

    public int getGoalPercentage() {
        return goalPercentage;
    }

    public void setGoalPercentage(int goalPercentage) {
        this.goalPercentage = goalPercentage;
    }

    public Map<String, Double> getDailyTotals() {
        return dailyTotals;
    }

    public void setDailyTotals(Map<String, Double> dailyTotals) {
        this.dailyTotals = dailyTotals;
    }

    public double getTotalSleepHours() {
        return totalSleepHours;
    }

    public void setTotalSleepHours(double totalSleepHours) {
        this.totalSleepHours = totalSleepHours;
    }

    public int getPtCount() {
        return ptCount;
    }

    public void setPtCount(int ptCount) {
        this.ptCount = ptCount;
    }

    public int getCoreCount() {
        return coreCount;
    }

    public void setCoreCount(int coreCount) {
        this.coreCount = coreCount;
    }

    public int getLiftCount() {
        return liftCount;
    }

    public void setLiftCount(int liftCount) {
        this.liftCount = liftCount;
    }

    public double getTotalCrossTrainMinutes() {
        return totalCrossTrainMinutes;
    }

    public void setTotalCrossTrainMinutes(double totalCrossTrainMinutes) {
        this.totalCrossTrainMinutes = totalCrossTrainMinutes;
    }

    public int getClearedDaysCount() {
        return clearedDaysCount;
    }

    public void setClearedDaysCount(int clearedDaysCount) {
        this.clearedDaysCount = clearedDaysCount;
    }

    public Map<String, Double> getShoeMileageTotals() {
        return shoeMileageTotals;
    }

    public void setShoeMileageTotals(Map<String, Double> shoeMileageTotals) {
        this.shoeMileageTotals = shoeMileageTotals;
    }
}
