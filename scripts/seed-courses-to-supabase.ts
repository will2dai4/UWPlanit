#!/usr/bin/env tsx

/**
 * Script to seed the Supabase courses table with data from courses.json
 * 
 * Usage:
 *   npm run seed:courses
 *   or
 *   tsx scripts/seed-courses-to-supabase.ts
 */

import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { join } from 'path';
import type { Database } from '../src/lib/supabase.types';
import type { CourseData } from '../src/types/course';

// Load environment variables
import { config } from 'dotenv';
import { resolve } from 'path';

// Load env files from project root; .env.local wins over .env
config({ path: [resolve(process.cwd(), '.env.local'), resolve(process.cwd(), '.env')] });

// Validate required environment variables
const requiredEnvVars = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY'
];

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    console.error(`❌ Missing required environment variable: ${envVar}`);
    process.exit(1);
  }
}

// Initialize Supabase client with service role key for admin operations
const supabase = createClient<Database>(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  }
);

/** Flag courses in the database that UW no longer lists. Returns how many are archived. */
async function archiveMissingCourses(currentIds: Set<string>): Promise<number> {
  const missing: string[] = [];
  const pageSize = 1000; // Supabase returns at most 1000 rows per request
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('courses')
      .select('id')
      .order('id')
      .range(from, from + pageSize - 1);
    if (error) throw error;
    missing.push(...data.map((c) => c.id).filter((id) => !currentIds.has(id)));
    if (data.length < pageSize) break;
  }

  for (let i = 0; i < missing.length; i += 100) {
    const { error } = await supabase
      .from('courses')
      .update({ archived: true })
      .in('id', missing.slice(i, i + 100));
    if (error) throw error;
  }
  return missing.length;
}

async function seedCourses() {
  try {
    console.log('🚀 Starting course data migration to Supabase...');

    // Read the courses data from JSON file
    const coursesDataPath = join(process.cwd(), 'src', 'data', 'courses.json');
    console.log(`📖 Reading courses data from: ${coursesDataPath}`);
    
    const coursesData: CourseData = JSON.parse(
      readFileSync(coursesDataPath, 'utf-8')
    );

    console.log(`📊 Found ${coursesData.courses.length} courses to migrate`);

    // Check if courses table is empty
    const { count: existingCount, error: countError } = await supabase
      .from('courses')
      .select('*', { count: 'exact', head: true });

    if (countError) {
      console.error('❌ Error checking existing courses:', countError);
      throw countError;
    }

    if (existingCount && existingCount > 0) {
      console.log(`⚠️  Found ${existingCount} existing courses in database`);
      
      // Ask for confirmation to proceed
      const shouldProceed = process.argv.includes('--force') || 
        process.argv.includes('--overwrite');
      
      if (!shouldProceed) {
        console.log('💡 Use --force flag to overwrite existing data');
        console.log('🛑 Migration cancelled to prevent data loss');
        return;
      }

      // Update in place. Deleting courses would cascade to plan_courses and wipe users' plans.
      console.log('♻️  Updating existing courses...');
    }

    // Prepare courses data for insertion
    const coursesToInsert = coursesData.courses.map(course => ({
      id: course.id,
      code: course.code,
      name: course.name,
      description: course.description || null,
      units: course.units || null,
      prerequisites: course.prerequisites || null,
      prerequisite_tree: course.prerequisite_tree || null,
      requirements_text: course.requirements_text || null,
      corequisites: course.corequisites || null,
      antirequisites: course.antirequisites || null,
      terms: course.terms || null,
      department: course.department,
      level: course.level || null,
      archived: false
    }));

    console.log('📝 Inserting courses into Supabase...');

    // Insert courses in batches to avoid timeout issues
    const batchSize = 100;
    let insertedCount = 0;
    let errorCount = 0;

    for (let i = 0; i < coursesToInsert.length; i += batchSize) {
      const batch = coursesToInsert.slice(i, i + batchSize);
      
      console.log(`📦 Processing batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(coursesToInsert.length / batchSize)} (${batch.length} courses)`);

      const { data, error } = await supabase
        .from('courses')
        .upsert(batch, { onConflict: 'id' })
        .select('id');

      if (error) {
        console.error(`❌ Error inserting batch starting at index ${i}:`, error);
        errorCount += batch.length;
      } else {
        insertedCount += data?.length || 0;
        console.log(`✅ Successfully inserted ${data?.length || 0} courses`);
      }
    }

    // Only archive after a clean run, so a failed batch can't leave things half updated
    if (errorCount === 0) {
      const archivedCount = await archiveMissingCourses(new Set(coursesToInsert.map((c) => c.id)));
      console.log(`🗄️  Archived ${archivedCount} courses that UW no longer lists`);
    }

    // Verify the migration
    const { count: finalCount, error: finalCountError } = await supabase
      .from('courses')
      .select('*', { count: 'exact', head: true });

    if (finalCountError) {
      console.error('❌ Error verifying migration:', finalCountError);
      throw finalCountError;
    }

    console.log('\n🎉 Migration completed!');
    console.log(`📊 Summary:`);
    console.log(`   • Total courses processed: ${coursesData.courses.length}`);
    console.log(`   • Successfully inserted: ${insertedCount}`);
    console.log(`   • Errors: ${errorCount}`);
    console.log(`   • Final count in database: ${finalCount}`);

    if (errorCount > 0) {
      console.log('⚠️  Some courses failed to insert. Check the errors above.');
      process.exit(1);
    }

    console.log('✅ All courses successfully migrated to Supabase!');

  } catch (error) {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  }
}

// Run the migration
if (require.main === module) {
  seedCourses();
}

export { seedCourses };
